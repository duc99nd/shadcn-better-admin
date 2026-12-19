import crypto from "node:crypto";
import type { db } from "@/db";
import { verification } from "@/db/schema";
import { getAuthBaseUrl, isTrustedProxy } from "@/lib/env";

type InsertCapableDb = Pick<typeof db, "insert">;

/**
 * Inserts a Better Auth-compatible single-use `reset-password:<token>` verification row
 * inside the caller's transaction and returns the raw token for email delivery.
 */
export async function createPasswordResetToken(
  tx: InsertCapableDb,
  userId: string,
  ttlMs: number
): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(24).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  await tx.insert(verification).values({
    id: crypto.randomUUID(),
    identifier: `reset-password:${token}`,
    value: userId,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });

  return { token, expiresAt };
}

/**
 * Resolves the canonical public origin for constructing email action URLs.
 */
export function resolveAppOrigin(request: Request): string {
  const configured = getAuthBaseUrl();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to request URL
    }
  }

  if (isTrustedProxy()) {
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (forwardedHost && (forwardedProto === "http" || forwardedProto === "https")) {
      return `${forwardedProto}://${forwardedHost}`;
    }
  }

  try {
    return new URL(request.url).origin;
  } catch {
    return "http://localhost:3000";
  }
}
