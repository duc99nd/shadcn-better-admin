import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import {
  extractRequestContext,
  recordAuditLog,
  type AuditAction,
  type AuditCategory,
  type AuditSeverity,
} from "@/lib/audit";
import { getServerSession, type AuthSession } from "@/lib/auth";
import { getAuthBaseUrl, isTrustedProxy } from "@/lib/env";
import { isAdminRole } from "@/lib/permissions";

export interface ImpersonationAttribution {
  id: string;
  email: string;
}

export interface GuardAuditInput {
  action: AuditAction | string;
  category: AuditCategory;
  severity?: AuditSeverity;
  targetType?: string | null;
  targetId?: string | null;
  targetLabel?: string | null;
  actorNameOverride?: string;
  metadata?: Record<string, unknown>;
}

export type SessionGuardSuccess = {
  ok: true;
  session: AuthSession;
  impersonatedBy: ImpersonationAttribution | null;
  recordAudit: (request: Request, input: GuardAuditInput) => Promise<void>;
};

export type SessionGuardResult = SessionGuardSuccess | { ok: false; response: NextResponse };

export type OriginGuardResult = { ok: true } | { ok: false; response: NextResponse };

function collectAllowedOrigins(request: Request): Set<string> {
  const allowed = new Set<string>();

  try {
    allowed.add(new URL(request.url).origin);
  } catch {
    // Ignore malformed request URL
  }

  // Only trust reverse-proxy forwarded host/proto headers when explicitly opted in via TRUST_PROXY=true.
  if (isTrustedProxy()) {
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();

    if (forwardedHost) {
      if (forwardedProto === "http" || forwardedProto === "https") {
        allowed.add(`${forwardedProto}://${forwardedHost}`);
      } else {
        try {
          const urlProto = new URL(request.url).protocol.replace(/:$/, "");
          allowed.add(`${urlProto}://${forwardedHost}`);
        } catch {
          allowed.add(`https://${forwardedHost}`);
        }
      }
    }
  }

  const configuredBaseUrl = getAuthBaseUrl();
  if (configuredBaseUrl) {
    try {
      allowed.add(new URL(configuredBaseUrl).origin);
    } catch {
      // Ignore malformed BETTER_AUTH_URL
    }
  }

  return allowed;
}

/**
 * Verifies that state-changing requests (`POST`, `PATCH`, `PUT`, `DELETE`)
 * originate from the same origin (or configured `BETTER_AUTH_URL`) via `Origin` / `Referer`.
 * `x-forwarded-host` / `x-forwarded-proto` are only honored when `TRUST_PROXY=true`.
 */
export function verifySameOrigin(request: Request): OriginGuardResult {
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");
  const sourceHeader = originHeader ?? refererHeader;

  if (!sourceHeader) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: missing Origin or Referer header" },
        { status: 403 }
      ),
    };
  }

  let candidateOrigin: string;
  try {
    const parsed = new URL(sourceHeader);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("Unsupported protocol");
    }
    candidateOrigin = parsed.origin;
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden: invalid request origin" }, { status: 403 }),
    };
  }

  const allowedOrigins = collectAllowedOrigins(request);
  if (!allowedOrigins.has(candidateOrigin)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: cross-origin request rejected" },
        { status: 403 }
      ),
    };
  }

  return { ok: true };
}

/**
 * Pure helper for merging impersonation attribution into audit log metadata.
 */
export function withImpersonationMetadata(
  metadata: Record<string, unknown> | undefined,
  impersonatedBy: ImpersonationAttribution | null
): Record<string, unknown> {
  if (!impersonatedBy) {
    return metadata ?? {};
  }
  return {
    ...(metadata ?? {}),
    impersonatedBy: {
      id: impersonatedBy.id,
      email: impersonatedBy.email,
    },
  };
}

async function resolveImpersonationAttribution(
  impersonatedById: string | null | undefined
): Promise<ImpersonationAttribution | null> {
  if (!impersonatedById) {
    return null;
  }

  const [adminUser] = await db
    .select({ id: userTable.id, email: userTable.email })
    .from(userTable)
    .where(eq(userTable.id, impersonatedById))
    .limit(1);

  return {
    id: impersonatedById,
    email: adminUser?.email ?? "unknown-admin",
  };
}

/**
 * Authoritatively verifies the current Better Auth session against the database,
 * rejects suspended (banned) accounts, resolves impersonation attribution once,
 * and returns a bound `recordAudit()` helper that automatically attributes
 * `metadata.impersonatedBy` whenever the session is impersonated.
 */
export async function requireActiveSession(): Promise<SessionGuardResult> {
  const session = await getServerSession();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  if (session.user.banned) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Account suspended by an administrator" },
        { status: 403 }
      ),
    };
  }

  const impersonatedBy = await resolveImpersonationAttribution(session.session.impersonatedBy);

  const recordAudit = async (request: Request, input: GuardAuditInput): Promise<void> => {
    const { ipAddress, userAgent } = extractRequestContext(request.headers);
    await recordAuditLog({
      action: input.action,
      category: input.category,
      severity: input.severity,
      actorId: session.user.id,
      actorEmail: session.user.email,
      actorName: input.actorNameOverride ?? session.user.name,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      targetLabel: input.targetLabel ?? null,
      ipAddress,
      userAgent,
      metadata: withImpersonationMetadata(input.metadata, impersonatedBy),
    });
  };

  return { ok: true, session, impersonatedBy, recordAudit };
}

/**
 * Verifies an active, non-banned session AND rejects impersonated sessions (403).
 * Use on security-sensitive account endpoints (session revocation, password, 2FA).
 */
export async function requireNonImpersonatedSession(): Promise<SessionGuardResult> {
  const result = await requireActiveSession();
  if (!result.ok) {
    return result;
  }

  if (result.impersonatedBy) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Forbidden: security actions are disabled while impersonating another user. Stop impersonating first.",
        },
        { status: 403 }
      ),
    };
  }

  return result;
}

/**
 * Verifies an active, non-banned session with the `admin` RBAC role.
 */
export async function requireAdminSession(): Promise<SessionGuardResult> {
  const result = await requireActiveSession();
  if (!result.ok) {
    return result;
  }

  if (!isAdminRole(result.session.user.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: administrator privileges required" },
        { status: 403 }
      ),
    };
  }

  return result;
}
