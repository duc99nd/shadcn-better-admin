import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { requireAdminSession, verifySameOrigin } from "@/lib/auth-guard";
import { resolveAppOrigin } from "@/lib/password-tokens";
import { forcePasswordResetForUser } from "@/lib/user-recovery";

const forceResetSchema = z
  .object({
    reason: z.string().trim().max(240).optional(),
  })
  .optional();

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireAdminSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing user ID" }, { status: 400 });
  }

  let body: unknown = undefined;
  const rawText = await request.text();
  if (rawText.trim().length > 0) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }
  }

  const parsed = forceResetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const reason = parsed.data?.reason || undefined;
  const result = await forcePasswordResetForUser({
    database: db,
    targetUserId: id,
    actorUserId: guard.session.user.id,
    actorName: guard.session.user.name,
    origin: resolveAppOrigin(request),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await guard.recordAudit(request, {
    action: "user.password_reset_forced",
    category: "users",
    severity: "critical",
    targetType: "user",
    targetId: result.target.id,
    targetLabel: result.target.email,
    metadata: {
      revokedSessionsCount: result.revokedSessionsCount,
      emailProvider: result.emailResult.provider,
      ...(reason ? { reason } : {}),
    },
  });

  return NextResponse.json({
    ok: true,
    revokedSessionsCount: result.revokedSessionsCount,
    emailProvider: result.emailResult.provider,
  });
}
