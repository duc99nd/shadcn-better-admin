import { NextResponse } from "next/server";
import { and, asc, desc, eq, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { user } from "@/db/schema";
import { requireActiveSession } from "@/lib/auth-guard";
import { toCsv } from "@/lib/csv";
import { APP_ROLES, normalizeRole } from "@/lib/permissions";
import { sqlLikeContains } from "@/lib/sql-utils";

const exportQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  role: z
    .enum(["all", ...APP_ROLES])
    .optional()
    .default("all"),
  status: z.enum(["all", "active", "banned"]).optional().default("all"),
  twoFactor: z.enum(["all", "enabled", "disabled"]).optional().default("all"),
  sortBy: z.enum(["createdAt", "name", "email", "role"]).optional().default("createdAt"),
  sortDir: z.enum(["asc", "desc"]).optional().default("desc"),
});

export async function GET(request: Request) {
  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { searchParams } = new URL(request.url);
  const parsed = exportQuerySchema.safeParse({
    search: searchParams.get("search") ?? undefined,
    role: searchParams.get("role") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    twoFactor: searchParams.get("twoFactor") ?? undefined,
    sortBy: searchParams.get("sortBy") ?? undefined,
    sortDir: searchParams.get("sortDir") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid export parameters" }, { status: 400 });
  }

  const { search, role, status, twoFactor, sortBy, sortDir } = parsed.data;
  const conditions: SQL[] = [];

  if (search) {
    const clause = or(sqlLikeContains(user.name, search), sqlLikeContains(user.email, search));
    if (clause) {
      conditions.push(clause);
    }
  }
  if (role !== "all") {
    conditions.push(eq(user.role, role));
  }
  if (status === "active") {
    conditions.push(eq(user.banned, false));
  } else if (status === "banned") {
    conditions.push(eq(user.banned, true));
  }
  if (twoFactor === "enabled") {
    conditions.push(eq(user.twoFactorEnabled, true));
  } else if (twoFactor === "disabled") {
    conditions.push(eq(user.twoFactorEnabled, false));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortBy === "name"
      ? user.name
      : sortBy === "email"
        ? user.email
        : sortBy === "role"
          ? user.role
          : user.createdAt;
  const orderExpr = sortDir === "asc" ? asc(sortColumn) : desc(sortColumn);

  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      twoFactorEnabled: user.twoFactorEnabled,
      banned: user.banned,
      banReason: user.banReason,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
    })
    .from(user)
    .where(whereClause)
    .orderBy(orderExpr, asc(user.id))
    .limit(5000);

  const csv = toCsv(
    ["ID", "Name", "Email", "Role", "2FA Enabled", "Status", "Ban Reason", "Verified", "Joined At"],
    rows.map((row) => [
      row.id,
      row.name,
      row.email,
      normalizeRole(row.role),
      row.twoFactorEnabled ? "yes" : "no",
      row.banned ? "banned" : "active",
      row.banReason ?? "",
      row.emailVerified ? "yes" : "no",
      row.createdAt.toISOString(),
    ])
  );

  const dateSlug = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="users-${dateSlug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
