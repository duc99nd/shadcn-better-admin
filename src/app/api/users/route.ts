import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, asc, count, desc, eq, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { user, verification } from "@/db/schema";
import { requireActiveSession, requireAdminSession, verifySameOrigin } from "@/lib/auth-guard";
import { sendEmail } from "@/lib/email";
import { renderUserInviteEmail } from "@/lib/email-templates";
import { createPasswordResetToken, resolveAppOrigin } from "@/lib/password-tokens";
import { APP_ROLES, normalizeRole, ROLE_META } from "@/lib/permissions";
import { sqlLikeContains } from "@/lib/sql-utils";

const querySchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  role: z
    .enum(["all", ...APP_ROLES])
    .optional()
    .default("all"),
  status: z.enum(["all", "active", "banned"]).optional().default("all"),
  twoFactor: z.enum(["all", "enabled", "disabled"]).optional().default("all"),
  sortBy: z.enum(["createdAt", "name", "email", "role"]).optional().default("createdAt"),
  sortDir: z.enum(["asc", "desc"]).optional().default("desc"),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(5).max(50).optional().default(10),
});

const inviteUserSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address").max(160),
  role: z.enum(APP_ROLES).default("viewer"),
});

const INVITE_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export async function GET(request: Request) {
  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    search: searchParams.get("search") ?? undefined,
    role: searchParams.get("role") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    twoFactor: searchParams.get("twoFactor") ?? undefined,
    sortBy: searchParams.get("sortBy") ?? undefined,
    sortDir: searchParams.get("sortDir") ?? undefined,
    page: searchParams.get("page") ?? undefined,
    pageSize: searchParams.get("pageSize") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameters", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { search, role, status, twoFactor, sortBy, sortDir, page, pageSize } = parsed.data;
  const conditions: SQL[] = [];

  if (search) {
    const searchClause = or(
      sqlLikeContains(user.name, search),
      sqlLikeContains(user.email, search)
    );
    if (searchClause) {
      conditions.push(searchClause);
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

  const [[totalRow], rows, allStatsRows] = await Promise.all([
    db.select({ value: count() }).from(user).where(whereClause),
    db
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
      })
      .from(user)
      .where(whereClause)
      .orderBy(orderExpr, asc(user.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({
        role: user.role,
        banned: user.banned,
        twoFactorEnabled: user.twoFactorEnabled,
      })
      .from(user),
  ]);

  const total = totalRow?.value ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return NextResponse.json({
    users: rows.map((row) => ({
      ...row,
      role: normalizeRole(row.role),
      createdAt: row.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
    totalPages,
    stats: {
      totalUsers: allStatsRows.length,
      adminCount: allStatsRows.filter((r) => r.role === "admin").length,
      bannedCount: allStatsRows.filter((r) => r.banned).length,
      twoFactorCount: allStatsRows.filter((r) => r.twoFactorEnabled).length,
    },
  });
}

function isUniqueEmailConstraintError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const msg = `${error.message} ${error.cause instanceof Error ? error.cause.message : ""}`;
  return (
    msg.includes("UNIQUE constraint failed") ||
    msg.includes("SQLITE_CONSTRAINT_UNIQUE") ||
    msg.includes("duplicate key value violates unique constraint") ||
    msg.includes("23505")
  );
}

export async function POST(request: Request) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireAdminSession();
  if (!guard.ok) {
    return guard.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = inviteUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Validation failed",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const normalizedEmail = parsed.data.email.toLowerCase();
  const existing = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, normalizedEmail))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json(
      { error: "A user with that email address already exists." },
      { status: 409 }
    );
  }

  const userId = crypto.randomUUID();
  const now = new Date();
  let inviteToken = "";

  try {
    await db.transaction(async (tx) => {
      await tx.insert(user).values({
        id: userId,
        name: parsed.data.name,
        email: normalizedEmail,
        emailVerified: false,
        image: null,
        role: parsed.data.role,
        banned: false,
        banReason: null,
        banExpires: null,
        twoFactorEnabled: false,
        createdAt: now,
        updatedAt: now,
      });

      const issued = await createPasswordResetToken(tx, userId, INVITE_TOKEN_TTL_MS);
      inviteToken = issued.token;
    });
  } catch (error) {
    if (isUniqueEmailConstraintError(error)) {
      return NextResponse.json(
        { error: "A user with that email address already exists." },
        { status: 409 }
      );
    }
    throw error;
  }

  const origin = resolveAppOrigin(request);
  const setupUrl = `${origin}/reset-password?token=${encodeURIComponent(inviteToken)}&invited=1`;
  const roleLabel = ROLE_META[parsed.data.role].label;
  const emailTemplate = renderUserInviteEmail({
    name: parsed.data.name,
    inviterName: guard.session.user.name,
    role: roleLabel,
    setupUrl,
  });

  let emailResult;
  try {
    emailResult = await sendEmail({
      to: normalizedEmail,
      subject: emailTemplate.subject,
      html: emailTemplate.html,
      text: emailTemplate.text,
      actionUrl: setupUrl,
      tag: "user-invite",
    });
  } catch (error) {
    // Roll back the unactivated account and invite token if delivery failed so the admin can retry cleanly.
    await db
      .transaction(async (tx) => {
        await tx
          .delete(verification)
          .where(eq(verification.identifier, `reset-password:${inviteToken}`));
        await tx.delete(user).where(eq(user.id, userId));
      })
      .catch(() => undefined);

    const detail = error instanceof Error ? error.message : "Email delivery failed";
    return NextResponse.json(
      { error: `Failed to send invitation email: ${detail}` },
      { status: 502 }
    );
  }

  await guard.recordAudit(request, {
    action: "user.invited",
    category: "users",
    severity: "info",
    targetType: "user",
    targetId: userId,
    targetLabel: normalizedEmail,
    metadata: {
      role: parsed.data.role,
      name: parsed.data.name,
      emailProvider: emailResult.provider,
    },
  });

  return NextResponse.json(
    {
      user: {
        id: userId,
        name: parsed.data.name,
        email: normalizedEmail,
        role: parsed.data.role,
        banned: false,
        twoFactorEnabled: false,
        emailVerified: false,
        createdAt: now.toISOString(),
      },
      inviteSent: true,
    },
    { status: 201 }
  );
}
