import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pin module graph to SQLite for the isolated in-memory test database, even when CI sets PostgreSQL DATABASE_URL.
vi.hoisted(() => {
  process.env.DATABASE_URL = "file::memory:";
});

import type { AppDatabase } from "@/db";
import * as sqliteSchema from "@/db/schema.sqlite";
import {
  API_KEY_PREFIX,
  MAX_ACTIVE_API_KEYS_PER_USER,
  getApiKeyStatus,
} from "@/lib/api-key-constants";
import {
  authenticateApiKey,
  createUserApiKey,
  extractBearerApiKey,
  generateApiKey,
  hasBearerAuthorization,
  hashApiKey,
  listUserApiKeys,
  revokeApiKeyRecord,
  verifyApiKeyHash,
} from "@/lib/api-keys";
import { canCreateProjects } from "@/lib/permissions";

async function createInMemoryTestDb(): Promise<{ db: AppDatabase; close: () => void }> {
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
    CREATE TABLE api_key (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      scopes TEXT NOT NULL DEFAULT '[]',
      last_used_at INTEGER,
      expires_at INTEGER,
      revoked_at INTEGER,
      created_at INTEGER NOT NULL
    );
  `);

  return {
    db: drizzle(client, { schema: sqliteSchema }),
    close: () => client.close(),
  };
}

function makeBearerRequest(token: string): Request {
  return new Request("http://localhost:3000/api/projects", {
    headers: { authorization: `Bearer ${token}` },
  });
}

describe("API key cryptography and header parsing", () => {
  it("generates unique sba_-prefixed tokens with deterministic SHA-256 digests", () => {
    const first = generateApiKey();
    const second = generateApiKey();

    expect(first.rawKey.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(first.rawKey.length).toBeGreaterThanOrEqual(44);
    expect(first.keyPrefix).toBe(first.rawKey.slice(0, 12));
    expect(first.keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.keyHash).toBe(hashApiKey(first.rawKey));
    expect(first.rawKey).not.toBe(second.rawKey);
    expect(first.keyHash).not.toBe(second.keyHash);
  });

  it("verifies SHA-256 digests in constant time and rejects malformed inputs", () => {
    const generated = generateApiKey();
    expect(verifyApiKeyHash(generated.keyHash, generated.keyHash)).toBe(true);
    expect(verifyApiKeyHash(hashApiKey("sba_wrong_token"), generated.keyHash)).toBe(false);
    expect(verifyApiKeyHash("not-hex", generated.keyHash)).toBe(false);
    expect(verifyApiKeyHash("abcd", generated.keyHash)).toBe(false);
  });

  it("extracts valid Bearer API keys and rejects malformed authorization headers", () => {
    const generated = generateApiKey();
    expect(hasBearerAuthorization(makeBearerRequest(generated.rawKey))).toBe(true);
    expect(extractBearerApiKey(makeBearerRequest(generated.rawKey))).toBe(generated.rawKey);

    expect(extractBearerApiKey(makeBearerRequest("not_sba_token_12345678901234567890"))).toBeNull();
    expect(extractBearerApiKey(makeBearerRequest("sba_too_short"))).toBeNull();
    expect(hasBearerAuthorization(new Request("http://localhost:3000/api/projects"))).toBe(false);
  });
});

describe("API key persistence, scoping, RBAC ceiling, expiration, and revocation", () => {
  let testDb: AppDatabase;
  let closeTestDb: () => void;

  beforeEach(async () => {
    const setup = await createInMemoryTestDb();
    testDb = setup.db;
    closeTestDb = setup.close;

    const now = new Date();
    await testDb.insert(sqliteSchema.user).values([
      {
        id: "admin-1",
        name: "Alex Admin",
        email: "admin@acme.dev",
        emailVerified: true,
        role: "admin",
        banned: false,
        twoFactorEnabled: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "viewer-1",
        name: "Valerie Viewer",
        email: "viewer@acme.dev",
        emailVerified: true,
        role: "viewer",
        banned: false,
        twoFactorEnabled: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "banned-1",
        name: "Bob Banned",
        email: "banned@acme.dev",
        emailVerified: true,
        role: "editor",
        banned: true,
        banReason: "Suspended",
        twoFactorEnabled: false,
        createdAt: now,
        updatedAt: now,
      },
    ]);
  });

  afterEach(() => {
    closeTestDb();
  });

  it("stores only SHA-256 hash, authenticates scoped requests, updates lastUsedAt, and enforces scopes", async () => {
    const created = await createUserApiKey(testDb, {
      userId: "admin-1",
      name: "Read-Only CI",
      scopes: ["projects:read"],
      expiresIn: "90d",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // DB stores hash, never raw secret
    const [stored] = await testDb
      .select()
      .from(sqliteSchema.apiKey)
      .where(eq(sqliteSchema.apiKey.id, created.item.id));
    expect(stored?.keyHash).toBe(hashApiKey(created.rawKey));
    expect(stored?.keyHash).not.toBe(created.rawKey);

    // Serialized list omits keyHash completely
    const listed = await listUserApiKeys(testDb, "admin-1");
    expect(listed).toHaveLength(1);
    expect("keyHash" in (listed[0] as unknown as Record<string, unknown>)).toBe(false);
    expect(getApiKeyStatus(listed[0]!)).toBe("active");

    // Matching scope succeeds and records lastUsedAt
    const usedAt = new Date("2026-12-20T12:00:00.000Z");
    const readAuth = await authenticateApiKey(
      testDb,
      makeBearerRequest(created.rawKey),
      "projects:read",
      usedAt
    );
    expect(readAuth.ok).toBe(true);
    if (readAuth.ok) {
      expect(readAuth.user.email).toBe("admin@acme.dev");
      expect(readAuth.apiKey.keyPrefix).toBe(created.item.keyPrefix);
    }

    const [afterUse] = await testDb
      .select({ lastUsedAt: sqliteSchema.apiKey.lastUsedAt })
      .from(sqliteSchema.apiKey)
      .where(eq(sqliteSchema.apiKey.id, created.item.id));
    expect(afterUse?.lastUsedAt?.toISOString()).toBe(usedAt.toISOString());

    // Missing scope rejected with 403
    const writeAuth = await authenticateApiKey(
      testDb,
      makeBearerRequest(created.rawKey),
      "projects:write"
    );
    expect(writeAuth).toMatchObject({ ok: false, status: 403 });
  });

  it("rejects revoked, expired, unknown, and banned-owner API keys", async () => {
    const baseTime = new Date("2026-01-01T00:00:00.000Z");
    const created = await createUserApiKey(testDb, {
      userId: "admin-1",
      name: "Short-lived Key",
      scopes: ["projects:read", "projects:write"],
      expiresIn: "30d",
      now: baseTime,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Expired after 31 days -> 401
    const expiredCheck = await authenticateApiKey(
      testDb,
      makeBearerRequest(created.rawKey),
      "projects:read",
      new Date("2026-02-05T00:00:00.000Z")
    );
    expect(expiredCheck).toMatchObject({ ok: false, status: 401 });

    // Revoke key -> 401 immediately; second revoke -> 409
    const revokeRes = await revokeApiKeyRecord(testDb, {
      keyId: created.item.id,
      userId: "admin-1",
      now: baseTime,
    });
    expect(revokeRes.ok).toBe(true);

    const doubleRevoke = await revokeApiKeyRecord(testDb, {
      keyId: created.item.id,
      userId: "admin-1",
      now: baseTime,
    });
    expect(doubleRevoke).toMatchObject({ ok: false, status: 409 });

    const afterRevoke = await authenticateApiKey(
      testDb,
      makeBearerRequest(created.rawKey),
      "projects:read",
      baseTime
    );
    expect(afterRevoke).toMatchObject({ ok: false, status: 401 });

    // Banned user's active key -> 403
    const bannedKey = await createUserApiKey(testDb, {
      userId: "banned-1",
      name: "Banned User Key",
      scopes: ["projects:read"],
      expiresIn: "never",
    });
    expect(bannedKey.ok).toBe(true);
    if (!bannedKey.ok) return;
    const bannedAuth = await authenticateApiKey(
      testDb,
      makeBearerRequest(bannedKey.rawKey),
      "projects:read"
    );
    expect(bannedAuth).toMatchObject({ ok: false, status: 403 });

    // Unknown key -> 401
    const unknownAuth = await authenticateApiKey(
      testDb,
      makeBearerRequest(generateApiKey().rawKey),
      "projects:read"
    );
    expect(unknownAuth).toMatchObject({ ok: false, status: 401 });
  });

  it("preserves owner RBAC ceiling for viewer-owned write-scoped keys and caps active key count", async () => {
    const viewerKey = await createUserApiKey(testDb, {
      userId: "viewer-1",
      name: "Viewer Write Key",
      scopes: ["projects:read", "projects:write"],
      expiresIn: "never",
    });
    expect(viewerKey.ok).toBe(true);
    if (!viewerKey.ok) return;

    const authResult = await authenticateApiKey(
      testDb,
      makeBearerRequest(viewerKey.rawKey),
      "projects:write"
    );
    expect(authResult.ok).toBe(true);
    if (authResult.ok) {
      expect(authResult.user.role).toBe("viewer");
      expect(canCreateProjects(authResult.user.role)).toBe(false);
    }

    // Cap active keys at MAX_ACTIVE_API_KEYS_PER_USER
    for (let i = 0; i < MAX_ACTIVE_API_KEYS_PER_USER; i += 1) {
      const res = await createUserApiKey(testDb, {
        userId: "admin-1",
        name: `Key ${i + 1}`,
        scopes: ["projects:read"],
        expiresIn: "30d",
      });
      expect(res.ok).toBe(true);
    }

    const overCap = await createUserApiKey(testDb, {
      userId: "admin-1",
      name: "Key Over Cap",
      scopes: ["projects:read"],
      expiresIn: "30d",
    });
    expect(overCap).toMatchObject({ ok: false, status: 400 });
  });
});
