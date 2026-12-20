import { and, desc, eq, gt, or } from "drizzle-orm";
import type { db as defaultDb } from "@/db";
import { account, auditLog, session as sessionTable, twoFactor, user } from "@/db/schema";
import type { ApiKeyItem } from "@/lib/api-key-constants";
import { listUserApiKeys } from "@/lib/api-keys";
import { sendEmail, type EmailDependencies, type SendEmailResult } from "@/lib/email";
import { renderPasswordResetEmail } from "@/lib/email-templates";
import { createPasswordResetToken } from "@/lib/password-tokens";
import { normalizeRole, type AppRole } from "@/lib/permissions";

export const FORCE_RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

export interface UserDetailProfile {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: AppRole;
  banned: boolean;
  banReason: string | null;
  twoFactorEnabled: boolean;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserDetailSession {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  impersonatedBy: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface UserDetailAuditEvent {
  id: string;
  action: string;
  category: string;
  severity: string;
  actorId: string | null;
  actorEmail: string;
  actorName: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface UserDetailPayload {
  user: UserDetailProfile;
  sessions: UserDetailSession[];
  apiKeys: ApiKeyItem[];
  auditLogs: UserDetailAuditEvent[];
}

function safeParseMetadata(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

/**
 * Loads an admin-only snapshot of a user's profile, active (non-expired) sessions,
 * and most recent user-scoped audit events. Raw session tokens are never selected.
 */
export async function loadUserDetail(
  database: typeof defaultDb,
  targetUserId: string
): Promise<UserDetailPayload | null> {
  const [target] = await database
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      banned: user.banned,
      banReason: user.banReason,
      twoFactorEnabled: user.twoFactorEnabled,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);

  if (!target) {
    return null;
  }

  const now = new Date();
  const [activeSessions, userApiKeys, scopedLogs] = await Promise.all([
    database
      .select({
        id: sessionTable.id,
        ipAddress: sessionTable.ipAddress,
        userAgent: sessionTable.userAgent,
        impersonatedBy: sessionTable.impersonatedBy,
        createdAt: sessionTable.createdAt,
        updatedAt: sessionTable.updatedAt,
        expiresAt: sessionTable.expiresAt,
      })
      .from(sessionTable)
      .where(and(eq(sessionTable.userId, target.id), gt(sessionTable.expiresAt, now)))
      .orderBy(desc(sessionTable.updatedAt)),
    listUserApiKeys(database, target.id),
    database
      .select({
        id: auditLog.id,
        action: auditLog.action,
        category: auditLog.category,
        severity: auditLog.severity,
        actorId: auditLog.actorId,
        actorEmail: auditLog.actorEmail,
        actorName: auditLog.actorName,
        targetType: auditLog.targetType,
        targetId: auditLog.targetId,
        targetLabel: auditLog.targetLabel,
        ipAddress: auditLog.ipAddress,
        userAgent: auditLog.userAgent,
        metadata: auditLog.metadata,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .where(
        or(
          eq(auditLog.actorId, target.id),
          and(eq(auditLog.targetType, "user"), eq(auditLog.targetId, target.id)),
          and(eq(auditLog.targetType, "account"), eq(auditLog.targetId, target.id))
        )
      )
      .orderBy(desc(auditLog.createdAt))
      .limit(50),
  ]);

  return {
    user: {
      ...target,
      role: normalizeRole(target.role),
      createdAt: target.createdAt.toISOString(),
      updatedAt: target.updatedAt.toISOString(),
    },
    sessions: activeSessions.map((row) => ({
      id: row.id,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      impersonatedBy: row.impersonatedBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    })),
    apiKeys: userApiKeys,
    auditLogs: scopedLogs.map((row) => ({
      id: row.id,
      action: row.action,
      category: row.category,
      severity: row.severity,
      actorId: row.actorId,
      actorEmail: row.actorEmail,
      actorName: row.actorName,
      targetType: row.targetType,
      targetId: row.targetId,
      targetLabel: row.targetLabel,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      metadata: safeParseMetadata(row.metadata),
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

export type ForceResetResult =
  | {
      ok: true;
      target: { id: string; email: string; name: string };
      revokedSessionsCount: number;
      emailResult: SendEmailResult;
      resetUrl: string;
    }
  | { ok: false; status: 400 | 404 | 502; error: string };

/**
 * Forces a password reset for a target user:
 * 1. Revokes every active session for the user.
 * 2. Invalidates their credential password hash (`password = null`).
 * 3. Issues a single-use Better Auth `reset-password:<token>` verification record (1h TTL).
 * 4. Sends the recovery email via the configured transactional email provider.
 */
export async function forcePasswordResetForUser(params: {
  database: typeof defaultDb;
  targetUserId: string;
  actorUserId: string;
  actorName: string;
  origin: string;
  emailDeps?: EmailDependencies;
  sendEmailFn?: typeof sendEmail;
}): Promise<ForceResetResult> {
  if (params.targetUserId === params.actorUserId) {
    return {
      ok: false,
      status: 400,
      error: "Use Account Security settings to change your own password.",
    };
  }

  const [target] = await params.database
    .select({
      id: user.id,
      email: user.email,
      name: user.name,
    })
    .from(user)
    .where(eq(user.id, params.targetUserId))
    .limit(1);

  if (!target) {
    return { ok: false, status: 404, error: "User not found" };
  }

  const now = new Date();
  let revokedSessionsCount = 0;
  let resetToken = "";

  await params.database.transaction(async (tx) => {
    const existingSessions = await tx
      .select({ id: sessionTable.id })
      .from(sessionTable)
      .where(eq(sessionTable.userId, target.id));

    revokedSessionsCount = existingSessions.length;

    if (revokedSessionsCount > 0) {
      await tx.delete(sessionTable).where(eq(sessionTable.userId, target.id));
    }

    // Invalidate existing credential password so the user must use the fresh reset link.
    await tx
      .update(account)
      .set({ password: null, updatedAt: now })
      .where(and(eq(account.userId, target.id), eq(account.providerId, "credential")));

    await tx.update(user).set({ updatedAt: now }).where(eq(user.id, target.id));

    const issued = await createPasswordResetToken(tx, target.id, FORCE_RESET_TOKEN_TTL_MS);
    resetToken = issued.token;
  });

  const resetUrl = `${params.origin}/reset-password?token=${encodeURIComponent(resetToken)}`;
  const emailContent = renderPasswordResetEmail({
    name: target.name,
    resetUrl,
    initiatedByAdmin: params.actorName,
  });

  const dispatcher = params.sendEmailFn ?? sendEmail;
  let emailResult: SendEmailResult;
  try {
    emailResult = await dispatcher(
      {
        to: target.email,
        subject: emailContent.subject,
        html: emailContent.html,
        text: emailContent.text,
        actionUrl: resetUrl,
        tag: "password-reset",
      },
      params.emailDeps
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Email delivery failed";
    return {
      ok: false,
      status: 502,
      error: `Sessions were revoked, but recovery email delivery failed: ${detail}`,
    };
  }

  return {
    ok: true,
    target,
    revokedSessionsCount,
    emailResult,
    resetUrl,
  };
}

export type RemoveTwoFactorResult =
  | { ok: true; target: { id: string; email: string; name: string } }
  | { ok: false; status: 400 | 404; error: string };

/**
 * Administrative 2FA emergency removal for users who lost their authenticator device.
 * Atomically deletes `two_factor` secrets/backup codes and sets `user.twoFactorEnabled = false`.
 */
export async function removeTwoFactorForUser(params: {
  database: typeof defaultDb;
  targetUserId: string;
  actorUserId: string;
}): Promise<RemoveTwoFactorResult> {
  if (params.targetUserId === params.actorUserId) {
    return {
      ok: false,
      status: 400,
      error: "Use Account Security settings to disable your own two-factor authentication.",
    };
  }

  const [target] = await params.database
    .select({
      id: user.id,
      email: user.email,
      name: user.name,
      twoFactorEnabled: user.twoFactorEnabled,
    })
    .from(user)
    .where(eq(user.id, params.targetUserId))
    .limit(1);

  if (!target) {
    return { ok: false, status: 404, error: "User not found" };
  }

  const existingRecords = await params.database
    .select({ id: twoFactor.id })
    .from(twoFactor)
    .where(eq(twoFactor.userId, target.id))
    .limit(1);

  if (!target.twoFactorEnabled && existingRecords.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Two-factor authentication is already disabled for this user.",
    };
  }

  const now = new Date();
  await params.database.transaction(async (tx) => {
    await tx.delete(twoFactor).where(eq(twoFactor.userId, target.id));
    await tx
      .update(user)
      .set({ twoFactorEnabled: false, updatedAt: now })
      .where(eq(user.id, target.id));
  });

  return {
    ok: true,
    target: { id: target.id, email: target.email, name: target.name },
  };
}
