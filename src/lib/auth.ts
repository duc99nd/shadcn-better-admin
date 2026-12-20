import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import {
  APIError,
  createAuthMiddleware,
  getAuthoritativeSessionFromCtx,
  isAPIError,
} from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { haveIBeenPwned } from "better-auth/plugins";
import { admin } from "better-auth/plugins/admin";
import { twoFactor } from "better-auth/plugins/two-factor";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db, dbDialect, schema } from "@/db";
import { assertAdminsRemain, LastAdminError } from "@/lib/admin-invariants";
import { extractRequestContext, recordAuditLog } from "@/lib/audit";
import { sendEmail } from "@/lib/email";
import { renderEmailVerificationEmail, renderPasswordResetEmail } from "@/lib/email-templates";
import {
  getAuthBaseUrl,
  getAuthSecret,
  getEmailProvider,
  getPasskeyRpId,
  getRateLimitStorage,
  isEmailVerificationRequired,
  isHibpCheckEnabled,
  isTrustedProxy,
} from "@/lib/env";
import { ac, roles } from "@/lib/permissions";

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null) {
    return value as Record<string, unknown>;
  }
  return {};
}

function getString(obj: Record<string, unknown>, key: string): string | undefined {
  const val = obj[key];
  return typeof val === "string" ? val : undefined;
}

export const IMPERSONATION_BLOCKED_PATHS = new Set<string>([
  "/change-password",
  "/set-password",
  "/change-email",
  "/delete-user",
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/generate-backup-codes",
  "/two-factor/get-totp-uri",
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
  "/revoke-session",
  "/revoke-other-sessions",
  "/revoke-sessions",
  "/passkey/generate-register-options",
  "/passkey/verify-registration",
  "/passkey/delete-passkey",
  "/passkey/update-passkey",
]);

async function resolveImpersonatorMeta(
  impersonatedById: string | null | undefined
): Promise<Record<string, unknown>> {
  if (!impersonatedById) {
    return {};
  }
  const [adminUser] = await db
    .select({ id: schema.user.id, email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, impersonatedById))
    .limit(1);

  return {
    impersonatedBy: {
      id: impersonatedById,
      email: adminUser?.email ?? "unknown-admin",
    },
  };
}

const socialProviders: {
  github?: { clientId: string; clientSecret: string };
  google?: { clientId: string; clientSecret: string };
} = {};

if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
  socialProviders.github = {
    clientId: process.env.GITHUB_CLIENT_ID,
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
  };
}

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  socialProviders.google = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  };
}

if (
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE !== "phase-production-build" &&
  !isTrustedProxy()
) {
  console.warn(
    '[auth] TRUST_PROXY is not "true": client IPs cannot be resolved, so Better Auth rate limits ' +
      "fall back to one shared bucket per path (a single client can exhaust sign-in for everyone) " +
      'and audit logs record 127.0.0.1. Set TRUST_PROXY="true" when running behind Vercel, ' +
      "Cloudflare, Nginx, or any proxy that overwrites X-Forwarded-For."
  );
}

export const auth = betterAuth({
  appName: "shadcn-better-admin",
  secret: getAuthSecret(),
  baseURL: getAuthBaseUrl(),
  database: drizzleAdapter(db, {
    provider: dbDialect,
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: isEmailVerificationRequired(),
    revokeSessionsOnPasswordReset: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    async sendResetPassword({ user, url }) {
      await recordAuditLog({
        action: "auth.password_reset_requested",
        category: "auth",
        severity: "warning",
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        targetType: "user",
        targetId: user.id,
        targetLabel: user.email,
        metadata: {
          channel: getEmailProvider(),
        },
      });
      const content = renderPasswordResetEmail({ name: user.name, resetUrl: url });
      await sendEmail({ to: user.email, ...content, actionUrl: url, tag: "password-reset" });
    },
    // A completed reset proves the user controls the mailbox (also covers invited users).
    async onPasswordReset({ user }) {
      if (!user.emailVerified) {
        await db
          .update(schema.user)
          .set({ emailVerified: true, updatedAt: new Date() })
          .where(eq(schema.user.id, user.id));
      }
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    async sendVerificationEmail({ user, url }) {
      await recordAuditLog({
        action: "auth.email_verification_sent",
        category: "auth",
        severity: "info",
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        targetType: "user",
        targetId: user.id,
        targetLabel: user.email,
        metadata: { channel: getEmailProvider() },
      });
      const content = renderEmailVerificationEmail({ name: user.name, verifyUrl: url });
      await sendEmail({ to: user.email, ...content, actionUrl: url, tag: "email-verification" });
    },
    async afterEmailVerification(user) {
      await recordAuditLog({
        action: "auth.email_verified",
        category: "auth",
        severity: "info",
        actorId: user.id,
        actorEmail: user.email,
        actorName: user.name,
        targetType: "user",
        targetId: user.id,
        targetLabel: user.email,
        metadata: {},
      });
    },
  },
  socialProviders,
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    // Keep cookieCache disabled so bans, role updates, and session revocations take effect immediately.
    cookieCache: {
      enabled: false,
    },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: isTrustedProxy() ? ["x-forwarded-for", "x-real-ip"] : [],
    },
  },
  // Explicit rate limiting with tight custom rules on sensitive auth endpoints.
  // Default `storage: "memory"` is scoped per Node.js process/instance. Set
  // `RATE_LIMIT_STORAGE=database` to share rate-limit buckets across replicas via `rate_limit`.
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    storage: getRateLimitStorage(),
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/passkey/verify-authentication": { window: 60, max: 10 },
      "/two-factor/verify-totp": { window: 60, max: 5 },
      "/two-factor/verify-backup-code": { window: 60, max: 5 },
      "/forget-password": { window: 300, max: 5 },
      "/request-password-reset": { window: 300, max: 5 },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (IMPERSONATION_BLOCKED_PATHS.has(ctx.path)) {
        const active = await getAuthoritativeSessionFromCtx<
          Record<string, unknown>,
          { impersonatedBy?: string | null }
        >(ctx);

        if (active?.session.impersonatedBy) {
          throw new APIError("FORBIDDEN", {
            message:
              "Security actions (password, 2FA, passkeys, email, session revocation) are disabled while impersonating another user.",
          });
        }
        return;
      }

      // Also enforce last-admin invariant on Better Auth built-in admin mutation endpoints
      if (
        ctx.path === "/admin/set-role" ||
        ctx.path === "/admin/ban-user" ||
        ctx.path === "/admin/remove-user"
      ) {
        const body = asRecord(ctx.body);
        const targetUserId = getString(body, "userId");
        const nextRole = getString(body, "role");
        const wouldRemoveAdmin =
          ctx.path === "/admin/ban-user" ||
          ctx.path === "/admin/remove-user" ||
          (ctx.path === "/admin/set-role" && nextRole !== "admin");

        if (targetUserId && wouldRemoveAdmin) {
          try {
            await assertAdminsRemain(db, [targetUserId]);
          } catch (error) {
            if (error instanceof LastAdminError) {
              throw new APIError("CONFLICT", { message: error.message });
            }
            throw error;
          }
        }
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const path = ctx.path;
      const returned = ctx.context.returned;
      const failed = isAPIError(returned) || returned instanceof Error;
      const body = asRecord(ctx.body);
      const { ipAddress, userAgent } = extractRequestContext(ctx.headers);
      const activeSession = ctx.context.newSession ?? ctx.context.session;
      const actor = activeSession?.user;
      const activeSessionRecord = asRecord(activeSession?.session);
      const impersonatedById = getString(activeSessionRecord, "impersonatedBy");
      const impersonationMeta =
        path === "/admin/impersonate-user" || path === "/admin/stop-impersonating"
          ? {}
          : await resolveImpersonatorMeta(impersonatedById);

      if (path === "/sign-in/email") {
        if (failed) {
          const attemptedEmail = getString(body, "email") ?? "unknown";
          await recordAuditLog({
            action: "auth.sign_in_failed",
            category: "auth",
            severity: "warning",
            actorEmail: attemptedEmail,
            actorName: attemptedEmail,
            ipAddress,
            userAgent,
            metadata: {
              method: "email",
              reason: returned instanceof Error ? returned.message : "invalid_credentials",
            },
          });
          return;
        }
        if (actor) {
          await recordAuditLog({
            action: "auth.sign_in",
            category: "auth",
            severity: "info",
            actorId: actor.id,
            actorEmail: actor.email,
            actorName: actor.name,
            targetType: "session",
            targetId: activeSession?.session.id ?? null,
            targetLabel: actor.email,
            ipAddress,
            userAgent,
            metadata: { method: "email", ...impersonationMeta },
          });
        }
        return;
      }

      if (path === "/two-factor/verify-totp" || path === "/two-factor/verify-backup-code") {
        const method = path === "/two-factor/verify-totp" ? "totp" : "backup_code";
        if (failed) {
          await recordAuditLog({
            action: "security.2fa_failed",
            category: "security",
            severity: "warning",
            actorId: actor?.id ?? null,
            actorEmail: actor?.email ?? "pending-2fa-challenge",
            actorName: actor?.name ?? "Two-Factor Challenge",
            targetType: "account",
            targetId: actor?.id ?? null,
            targetLabel: actor?.email ?? "pending-2fa-challenge",
            ipAddress,
            userAgent,
            metadata: {
              method,
              reason: returned instanceof Error ? returned.message : "invalid_code",
            },
          });
          return;
        }
        if (actor) {
          await recordAuditLog({
            action: "security.2fa_verified",
            category: "security",
            severity: "info",
            actorId: actor.id,
            actorEmail: actor.email,
            actorName: actor.name,
            targetType: "account",
            targetId: actor.id,
            targetLabel: actor.email,
            ipAddress,
            userAgent,
            metadata: { method, ...impersonationMeta },
          });
        }
        return;
      }

      if (path === "/passkey/verify-authentication") {
        if (failed) {
          await recordAuditLog({
            action: "auth.sign_in_failed",
            category: "auth",
            severity: "warning",
            actorEmail: "passkey-challenge",
            actorName: "Passkey Sign-In",
            ipAddress,
            userAgent,
            metadata: {
              method: "passkey",
              reason: returned instanceof Error ? returned.message : "authentication_failed",
            },
          });
          return;
        }
        const returnedPayload = asRecord(returned);
        const returnedUser = asRecord(returnedPayload.user);
        const returnedSession = asRecord(returnedPayload.session);
        const actorId = actor?.id ?? getString(returnedUser, "id") ?? null;
        const actorEmail = actor?.email ?? getString(returnedUser, "email") ?? "passkey-user";
        const actorName = actor?.name ?? getString(returnedUser, "name") ?? actorEmail;
        const sessionId = activeSession?.session.id ?? getString(returnedSession, "id") ?? null;

        await recordAuditLog({
          action: "auth.passkey_sign_in",
          category: "auth",
          severity: "info",
          actorId,
          actorEmail,
          actorName,
          targetType: "session",
          targetId: sessionId,
          targetLabel: actorEmail,
          ipAddress,
          userAgent,
          metadata: { method: "passkey", ...impersonationMeta },
        });
        return;
      }

      if (failed) {
        return;
      }

      if (path === "/passkey/verify-registration" && actor) {
        const createdPasskey = asRecord(returned);
        const passkeyId = getString(createdPasskey, "id") ?? null;
        const passkeyName = getString(createdPasskey, "name") ?? "Passkey";
        await recordAuditLog({
          action: "security.passkey_added",
          category: "security",
          severity: "info",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "passkey",
          targetId: passkeyId,
          targetLabel: passkeyName,
          ipAddress,
          userAgent,
          metadata: {
            name: passkeyName,
            deviceType: getString(createdPasskey, "deviceType") ?? null,
            backedUp: Boolean(createdPasskey.backedUp),
            aaguid: getString(createdPasskey, "aaguid") ?? null,
            ...impersonationMeta,
          },
        });
        return;
      }

      if (path === "/passkey/delete-passkey" && actor) {
        const passkeyId = getString(body, "id") ?? null;
        await recordAuditLog({
          action: "security.passkey_removed",
          category: "security",
          severity: "warning",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "passkey",
          targetId: passkeyId,
          targetLabel: actor.email,
          ipAddress,
          userAgent,
          metadata: {
            passkeyId,
            ...impersonationMeta,
          },
        });
        return;
      }

      if (path === "/reset-password") {
        await recordAuditLog({
          action: "security.password_reset_completed",
          category: "security",
          severity: "warning",
          actorId: actor?.id ?? null,
          actorEmail: actor?.email ?? "password-reset-token",
          actorName: actor?.name ?? "Password Reset",
          targetType: "account",
          targetId: actor?.id ?? null,
          targetLabel: actor?.email ?? "account-recovery",
          ipAddress,
          userAgent,
          metadata: { method: "reset_token" },
        });
        return;
      }

      if (path === "/sign-up/email" && actor) {
        await recordAuditLog({
          action: "auth.sign_up",
          category: "auth",
          severity: "info",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "user",
          targetId: actor.id,
          targetLabel: actor.email,
          ipAddress,
          userAgent,
          metadata: { method: "email" },
        });
        return;
      }

      if (path === "/sign-out" && actor) {
        await recordAuditLog({
          action: "auth.sign_out",
          category: "auth",
          severity: "info",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "session",
          targetId: activeSession?.session.id ?? null,
          targetLabel: actor.email,
          ipAddress,
          userAgent,
          metadata: { ...impersonationMeta },
        });
        return;
      }

      if (path === "/two-factor/enable" && actor) {
        await recordAuditLog({
          action: "security.2fa_enabled",
          category: "security",
          severity: "info",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "account",
          targetId: actor.id,
          targetLabel: actor.email,
          ipAddress,
          userAgent,
          metadata: { method: "totp", status: "setup_initiated", ...impersonationMeta },
        });
        return;
      }

      if (path === "/two-factor/disable" && actor) {
        await recordAuditLog({
          action: "security.2fa_disabled",
          category: "security",
          severity: "warning",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "account",
          targetId: actor.id,
          targetLabel: actor.email,
          ipAddress,
          userAgent,
          metadata: { ...impersonationMeta },
        });
        return;
      }

      if (path === "/two-factor/generate-backup-codes" && actor) {
        await recordAuditLog({
          action: "security.backup_codes_regenerated",
          category: "security",
          severity: "warning",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "account",
          targetId: actor.id,
          targetLabel: actor.email,
          ipAddress,
          userAgent,
          metadata: { ...impersonationMeta },
        });
        return;
      }

      if (path === "/change-password" && actor) {
        await recordAuditLog({
          action: "security.password_changed",
          category: "security",
          severity: "warning",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "account",
          targetId: actor.id,
          targetLabel: actor.email,
          ipAddress,
          userAgent,
          metadata: {
            revokeOtherSessions: Boolean(body.revokeOtherSessions),
            ...impersonationMeta,
          },
        });
        return;
      }

      if (path === "/revoke-session" && actor) {
        await recordAuditLog({
          action: "session.revoked",
          category: "session",
          severity: "warning",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "session",
          targetId: null,
          targetLabel: actor.email,
          ipAddress,
          userAgent,
          metadata: { scope: "single_session", ...impersonationMeta },
        });
        return;
      }

      if (path === "/revoke-other-sessions" && actor) {
        await recordAuditLog({
          action: "session.revoked_others",
          category: "session",
          severity: "warning",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "session",
          targetId: actor.id,
          targetLabel: actor.email,
          ipAddress,
          userAgent,
          metadata: { ...impersonationMeta },
        });
        return;
      }

      if (path === "/admin/set-role" && actor) {
        const targetUserId = getString(body, "userId") ?? null;
        const newRole = getString(body, "role") ?? "viewer";
        await recordAuditLog({
          action: "user.role_updated",
          category: "users",
          severity: "warning",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "user",
          targetId: targetUserId,
          targetLabel: targetUserId,
          ipAddress,
          userAgent,
          metadata: { role: newRole, ...impersonationMeta },
        });
        return;
      }

      if (path === "/admin/ban-user" && actor) {
        const targetUserId = getString(body, "userId") ?? null;
        await recordAuditLog({
          action: "user.banned",
          category: "users",
          severity: "critical",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "user",
          targetId: targetUserId,
          targetLabel: targetUserId,
          ipAddress,
          userAgent,
          metadata: {
            banReason: getString(body, "banReason") ?? "Policy violation",
            ...impersonationMeta,
          },
        });
        return;
      }

      if (path === "/admin/unban-user" && actor) {
        const targetUserId = getString(body, "userId") ?? null;
        await recordAuditLog({
          action: "user.unbanned",
          category: "users",
          severity: "info",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "user",
          targetId: targetUserId,
          targetLabel: targetUserId,
          ipAddress,
          userAgent,
          metadata: { ...impersonationMeta },
        });
        return;
      }

      if (path === "/admin/create-user" && actor) {
        const createdEmail = getString(body, "email") ?? "new-user";
        await recordAuditLog({
          action: "user.created",
          category: "users",
          severity: "info",
          actorId: actor.id,
          actorEmail: actor.email,
          actorName: actor.name,
          targetType: "user",
          targetLabel: createdEmail,
          ipAddress,
          userAgent,
          metadata: { role: getString(body, "role") ?? "viewer", ...impersonationMeta },
        });
        return;
      }

      if (path === "/admin/impersonate-user") {
        const adminActor = ctx.context.session?.user ?? actor;
        const returnedUser = asRecord(asRecord(returned).user);
        const targetId = getString(body, "userId") ?? getString(returnedUser, "id") ?? null;
        const targetEmail = getString(returnedUser, "email") ?? targetId;
        if (adminActor) {
          await recordAuditLog({
            action: "user.impersonated",
            category: "users",
            severity: "critical",
            actorId: adminActor.id,
            actorEmail: adminActor.email,
            actorName: adminActor.name,
            targetType: "user",
            targetId,
            targetLabel: targetEmail,
            ipAddress,
            userAgent,
            metadata: {
              impersonatedUserId: targetId,
              impersonatedEmail: targetEmail,
            },
          });
        }
        return;
      }

      if (path === "/admin/stop-impersonating") {
        const returnedUser = asRecord(asRecord(returned).user);
        const previousUser = ctx.context.session?.user;
        const restoredAdmin = ctx.context.newSession?.user;
        const actorId = restoredAdmin?.id ?? getString(returnedUser, "id") ?? null;
        const actorEmail =
          restoredAdmin?.email ??
          getString(returnedUser, "email") ??
          previousUser?.email ??
          "admin";
        const actorName =
          restoredAdmin?.name ?? getString(returnedUser, "name") ?? previousUser?.name ?? "Admin";

        await recordAuditLog({
          action: "user.impersonation_stopped",
          category: "users",
          severity: "warning",
          actorId,
          actorEmail,
          actorName,
          targetType: "user",
          targetId: previousUser?.id ?? null,
          targetLabel: previousUser?.email ?? null,
          ipAddress,
          userAgent,
          metadata: {
            previousImpersonatedUserId: previousUser?.id ?? null,
            previousImpersonatedEmail: previousUser?.email ?? null,
          },
        });
      }
    }),
  },
  plugins: [
    twoFactor({
      issuer: "shadcn-better-admin",
      totpOptions: {
        digits: 6,
        period: 30,
      },
      backupCodeOptions: {
        amount: 8,
        length: 10,
      },
    }),
    admin({
      ac,
      roles,
      defaultRole: "viewer",
      adminRoles: ["admin"],
      allowImpersonatingAdmins: false,
    }),
    passkey({
      rpID: getPasskeyRpId(),
      rpName: "shadcn-better-admin",
      authentication: {
        // Prevent suspended accounts from minting a session via Passkey WebAuthn.
        async afterVerification({ clientData }) {
          const [owner] = await db
            .select({
              banned: schema.user.banned,
              banExpires: schema.user.banExpires,
            })
            .from(schema.passkey)
            .innerJoin(schema.user, eq(schema.passkey.userId, schema.user.id))
            .where(eq(schema.passkey.credentialID, clientData.id))
            .limit(1);

          if (owner?.banned && (!owner.banExpires || owner.banExpires > new Date())) {
            throw new APIError("FORBIDDEN", {
              message: "This account has been suspended by an administrator.",
            });
          }
        },
      },
    }),
    haveIBeenPwned({
      enabled: isHibpCheckEnabled(),
    }),
    nextCookies(),
  ],
});

export type AuthSession = typeof auth.$Infer.Session;

export async function getServerSession(): Promise<AuthSession | null> {
  return auth.api.getSession({
    headers: await headers(),
  });
}
