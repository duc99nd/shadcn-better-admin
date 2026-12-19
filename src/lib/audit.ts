import crypto from "node:crypto";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import type { AuditAction, AuditCategory, AuditSeverity } from "@/lib/audit-constants";
import { isTrustedProxy } from "@/lib/env";

export {
  AUDIT_ACTIONS,
  AUDIT_ACTION_META,
  getAuditActionLabel,
  type AuditAction,
  type AuditCategory,
  type AuditSeverity,
} from "@/lib/audit-constants";

export interface RecordAuditLogInput {
  action: AuditAction | string;
  category: AuditCategory;
  severity?: AuditSeverity;
  actorId?: string | null;
  actorEmail: string;
  actorName: string;
  targetType?: string | null;
  targetId?: string | null;
  targetLabel?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
  createdAt?: Date;
}

export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  try {
    await db.insert(auditLog).values({
      id: crypto.randomUUID(),
      action: input.action,
      category: input.category,
      severity: input.severity ?? "info",
      actorId: input.actorId ?? null,
      actorEmail: input.actorEmail,
      actorName: input.actorName,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      targetLabel: input.targetLabel ?? null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      metadata: JSON.stringify(input.metadata ?? {}),
      createdAt: input.createdAt ?? new Date(),
    });
  } catch (error) {
    console.error("[audit] Failed to persist audit log event:", error);
  }
}

export function extractRequestContext(headers: Headers | undefined | null): {
  ipAddress: string;
  userAgent: string;
} {
  if (!headers) {
    return { ipAddress: "127.0.0.1", userAgent: "Unknown" };
  }
  const userAgent = headers.get("user-agent") ?? "Unknown";
  if (!isTrustedProxy()) {
    return { ipAddress: "127.0.0.1", userAgent };
  }
  const forwarded = headers.get("x-forwarded-for");
  const realIp = headers.get("x-real-ip");
  const ipAddress = forwarded?.split(",")[0]?.trim() || realIp?.trim() || "127.0.0.1";
  return { ipAddress, userAgent };
}
