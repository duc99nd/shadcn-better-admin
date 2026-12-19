import { NextResponse } from "next/server";
import { and, count, desc, eq, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { requireActiveSession } from "@/lib/auth-guard";
import { canInspectAuditLogs } from "@/lib/permissions";
import { sqlLikeContains } from "@/lib/sql-utils";

const auditQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  action: z.string().trim().max(80).optional().default("all"),
  category: z
    .enum(["all", "auth", "security", "users", "session", "profile", "projects"])
    .optional()
    .default("all"),
  severity: z.enum(["all", "info", "warning", "critical"]).optional().default("all"),
  actor: z.string().trim().max(160).optional().default("all"),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(5).max(50).optional().default(15),
});

export async function GET(request: Request) {
  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { searchParams } = new URL(request.url);
  const parsed = auditQuerySchema.safeParse({
    search: searchParams.get("search") ?? undefined,
    action: searchParams.get("action") ?? undefined,
    category: searchParams.get("category") ?? undefined,
    severity: searchParams.get("severity") ?? undefined,
    actor: searchParams.get("actor") ?? undefined,
    page: searchParams.get("page") ?? undefined,
    pageSize: searchParams.get("pageSize") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameters", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { search, action, category, severity, actor, page, pageSize } = parsed.data;
  const allowFullInspect = canInspectAuditLogs(guard.session.user.role);
  const conditions: SQL[] = [];

  if (search) {
    const searchFields = [
      sqlLikeContains(auditLog.action, search),
      sqlLikeContains(auditLog.actorName, search),
      sqlLikeContains(auditLog.actorEmail, search),
      sqlLikeContains(auditLog.targetLabel, search),
    ];
    if (allowFullInspect) {
      searchFields.push(sqlLikeContains(auditLog.ipAddress, search));
    }
    const clause = or(...searchFields);
    if (clause) {
      conditions.push(clause);
    }
  }
  if (action !== "all") {
    conditions.push(eq(auditLog.action, action));
  }
  if (category !== "all") {
    conditions.push(eq(auditLog.category, category));
  }
  if (severity !== "all") {
    conditions.push(eq(auditLog.severity, severity));
  }
  if (actor !== "all") {
    conditions.push(eq(auditLog.actorEmail, actor));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [[totalRow], rows, allMetaRows] = await Promise.all([
    db.select({ value: count() }).from(auditLog).where(whereClause),
    db
      .select()
      .from(auditLog)
      .where(whereClause)
      .orderBy(desc(auditLog.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({
        action: auditLog.action,
        actorEmail: auditLog.actorEmail,
        actorName: auditLog.actorName,
        severity: auditLog.severity,
      })
      .from(auditLog)
      .orderBy(desc(auditLog.createdAt))
      .limit(500),
  ]);

  const distinctActions = Array.from(new Set(allMetaRows.map((r) => r.action))).sort();
  const actorMap = new Map<string, string>();
  for (const row of allMetaRows) {
    if (!actorMap.has(row.actorEmail)) {
      actorMap.set(row.actorEmail, row.actorName);
    }
  }
  const distinctActors = Array.from(actorMap.entries())
    .map(([email, name]) => ({ email, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const total = totalRow?.value ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return NextResponse.json({
    logs: rows.map((row) => ({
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
      ipAddress: allowFullInspect ? row.ipAddress : null,
      userAgent: allowFullInspect ? row.userAgent : null,
      metadata: allowFullInspect ? row.metadata : "{}",
      createdAt: row.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
    totalPages,
    canInspect: allowFullInspect,
    filters: {
      actions: distinctActions,
      actors: distinctActors,
    },
    summary: {
      totalEvents: allMetaRows.length,
      warningCount: allMetaRows.filter((r) => r.severity === "warning").length,
      criticalCount: allMetaRows.filter((r) => r.severity === "critical").length,
    },
  });
}
