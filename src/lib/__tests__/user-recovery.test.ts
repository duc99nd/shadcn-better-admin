import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pin this unit test's module graph to SQLite so `@/db/schema` always matches
// the isolated `:memory:` libSQL database even when `npm run test` runs with a
// PostgreSQL `DATABASE_URL` in CI.
vi.hoisted(() => {
  process.env.DATABASE_URL = "file::memory:";
});

import type { AppDatabase } from "@/db";
import * as sqliteSchema from "@/db/schema.sqlite";
import { forcePasswordResetForUser, removeTwoFactorForUser } from "@/lib/user-recovery";

async function createInMemoryTestDb(): Promise<{
  db: AppDatabase;
  close: () => void;
}> {
  const client = createClient({ url: ":memory:" });
  await client.executeMultiple(`
    CREATE TABLE user (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      email_verified INTEGER NOT NULL DEFAULT 0,
      image TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      role TEXT NOT NULL DEFAULT 'viewer',
      banned INTEGER NOT NULL DEFAULT 0,
      ban_reason TEXT,
      ban_expires INTEGER,
      two_factor_enabled INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE session (
      id TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      impersonated_by TEXT
    );
    CREATE TABLE account (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      access_token TEXT,
      refresh_token TEXT,
      id_token TEXT,
      access_token_expires_at INTEGER,
      refresh_token_expires_at INTEGER,
      scope TEXT,
      password TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE verification (
      id TEXT PRIMARY KEY,
      identifier TEXT NOT NULL,
      value TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER,
      updated_at INTEGER
    );
    CREATE TABLE two_factor (
      id TEXT PRIMARY KEY,
      secret TEXT NOT NULL,
      backup_codes TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      verified INTEGER NOT NULL DEFAULT 1,
      failed_verification_count INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER
    );
  `);

  const db = drizzle(client, { schema: sqliteSchema });
  return {
    db,
    close: () => client.close(),
  };
}

describe("Admin user recovery workflows (force reset & 2FA removal)", () => {
  let testDb: AppDatabase;
  let closeTestDb: () => void;

  beforeEach(async () => {
    const setup = await createInMemoryTestDb();
    testDb = setup.db;
    closeTestDb = setup.close;

    const now = new Date();
    const future = new Date(now.getTime() + 86_400_000);

    await testDb.insert(sqliteSchema.user).values([
      {
        id: "admin-1",
        name: "Alex Admin",
        email: "admin@acme.dev",
        emailVerified: true,
        role: "admin",
        banned: false,
        twoFactorEnabled: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "target-1",
        name: "Daniel Kim",
        email: "daniel.kim@acme.dev",
        emailVerified: true,
        role: "editor",
        banned: false,
        twoFactorEnabled: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await testDb.insert(sqliteSchema.account).values({
      id: "acc-target-1",
      accountId: "target-1",
      providerId: "credential",
      userId: "target-1",
      password: "scrypt:hashed-old-password",
      createdAt: now,
      updatedAt: now,
    });

    await testDb.insert(sqliteSchema.session).values([
      {
        id: "sess-1",
        userId: "target-1",
        token: "tok-1",
        ipAddress: "203.0.113.10",
        userAgent: "Chrome",
        createdAt: now,
        updatedAt: now,
        expiresAt: future,
      },
      {
        id: "sess-2",
        userId: "target-1",
        token: "tok-2",
        ipAddress: "203.0.113.11",
        userAgent: "Firefox",
        createdAt: now,
        updatedAt: now,
        expiresAt: future,
      },
    ]);

    await testDb.insert(sqliteSchema.twoFactor).values({
      id: "2fa-target-1",
      userId: "target-1",
      secret: "encrypted-totp-secret",
      backupCodes: "encrypted-backup-codes",
      verified: true,
      failedVerificationCount: 0,
    });
  });

  afterEach(() => {
    closeTestDb();
  });

  it("revokes all sessions, invalidates credential password, creates reset token, and emails target user", async () => {
    const sendEmailFn = vi.fn().mockResolvedValue({
      provider: "console" as const,
      messageId: "console-test-1",
    });

    const result = await forcePasswordResetForUser({
      database: testDb,
      targetUserId: "target-1",
      actorUserId: "admin-1",
      actorName: "Alex Admin",
      origin: "https://admin.acme.dev",
      sendEmailFn,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.revokedSessionsCount).toBe(2);
    expect(result.resetUrl).toMatch(/^https:\/\/admin\.acme\.dev\/reset-password\?token=/);
    expect(sendEmailFn).toHaveBeenCalledOnce();
    expect(sendEmailFn.mock.calls[0]?.[0]).toMatchObject({
      to: "daniel.kim@acme.dev",
      tag: "password-reset",
      actionUrl: result.resetUrl,
    });

    const remainingSessions = await testDb
      .select()
      .from(sqliteSchema.session)
      .where(eq(sqliteSchema.session.userId, "target-1"));
    expect(remainingSessions).toHaveLength(0);

    const [credAccount] = await testDb
      .select()
      .from(sqliteSchema.account)
      .where(eq(sqliteSchema.account.userId, "target-1"));
    expect(credAccount?.password).toBeNull();

    const verifications = await testDb.select().from(sqliteSchema.verification);
    expect(verifications).toHaveLength(1);
    expect(verifications[0]?.identifier).toMatch(/^reset-password:/);
    expect(verifications[0]?.value).toBe("target-1");
  });

  it("blocks self force-reset and returns 404 for unknown users", async () => {
    const selfRes = await forcePasswordResetForUser({
      database: testDb,
      targetUserId: "admin-1",
      actorUserId: "admin-1",
      actorName: "Alex Admin",
      origin: "https://admin.acme.dev",
    });
    expect(selfRes).toMatchObject({ ok: false, status: 400 });

    const missingRes = await forcePasswordResetForUser({
      database: testDb,
      targetUserId: "does-not-exist",
      actorUserId: "admin-1",
      actorName: "Alex Admin",
      origin: "https://admin.acme.dev",
    });
    expect(missingRes).toMatchObject({ ok: false, status: 404 });
  });

  it("removes two_factor secrets and clears twoFactorEnabled atomically", async () => {
    const res = await removeTwoFactorForUser({
      database: testDb,
      targetUserId: "target-1",
      actorUserId: "admin-1",
    });
    expect(res.ok).toBe(true);

    const [updatedUser] = await testDb
      .select({ twoFactorEnabled: sqliteSchema.user.twoFactorEnabled })
      .from(sqliteSchema.user)
      .where(eq(sqliteSchema.user.id, "target-1"));
    expect(updatedUser?.twoFactorEnabled).toBe(false);

    const remaining2fa = await testDb
      .select()
      .from(sqliteSchema.twoFactor)
      .where(eq(sqliteSchema.twoFactor.userId, "target-1"));
    expect(remaining2fa).toHaveLength(0);

    // Second call should report already disabled (400)
    const repeat = await removeTwoFactorForUser({
      database: testDb,
      targetUserId: "target-1",
      actorUserId: "admin-1",
    });
    expect(repeat).toMatchObject({ ok: false, status: 400 });
  });
});
