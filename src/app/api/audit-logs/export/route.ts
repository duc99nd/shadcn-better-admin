import { NextResponse } from "next/server";
import { and, desc, eq, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { auditLog } from "@/db/schema";
import { requireActiveSession } from "@/lib/auth-guard";
import { toCsv } from "@/lib/csv";
import { canInspectAuditLogs } from "@/lib/permissions";
import { sqlLikeContains } from "@/lib/sql-utils";

const exportQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  action: z.string().trim().max(80).optional().default("all"),
  category: z
    .enum(["all", "auth", "security", "users", "session", "profile", "projects"])
    .optional()
    .default("all"),
  severity: z.enum(["all", "info", "warning", "critical"]).optional().default("all"),
  actor: z.string().trim().max(160).optional().default("all"),
});

export async function GET(request: Request) {
  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { searchParams } = new URL(request.url);
  const parsed = exportQuerySchema.safeParse({
    search: searchParams.get("search") ?? undefined,
    action: searchParams.get("action") ?? undefined,
    category: searchParams.get("category") ?? undefined,
    severity: searchParams.get("severity") ?? undefined,
    actor: searchParams.get("actor") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid export parameters" }, { status: 400 });
  }

  const { search, action, category, severity, actor } = parsed.data;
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
  const rows = await db
    .select()
    .from(auditLog)
    .where(whereClause)
    .orderBy(desc(auditLog.createdAt))
    .limit(5000);

  // Viewers NEVER receive ipAddress, userAgent, or metadata columns
  const csv = allowFullInspect
    ? toCsv(
        [
          "ID",
          "Timestamp",
          "Severity",
          "Category",
          "Action",
          "Actor Name",
          "Actor Email",
          "Target Type",
          "Target",
          "IP Address",
          "User Agent",
          "Metadata",
        ],
        rows.map((row) => [
          row.id,
          row.createdAt.toISOString(),
          row.severity,
          row.category,
          row.action,
          row.actorName,
          row.actorEmail,
          row.targetType ?? "",
          row.targetLabel ?? "",
          row.ipAddress ?? "",
          row.userAgent ?? "",
          row.metadata,
        ])
      )
    : toCsv(
        [
          "ID",
          "Timestamp",
          "Severity",
          "Category",
          "Action",
          "Actor Name",
          "Actor Email",
          "Target",
        ],
        rows.map((row) => [
          row.id,
          row.createdAt.toISOString(),
          row.severity,
          row.category,
          row.action,
          row.actorName,
          row.actorEmail,
          row.targetLabel ?? "",
        ])
      );

  const dateSlug = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="audit-logs-${dateSlug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
