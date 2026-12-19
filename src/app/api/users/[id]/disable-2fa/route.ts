import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { requireAdminSession, verifySameOrigin } from "@/lib/auth-guard";
import { removeTwoFactorForUser } from "@/lib/user-recovery";

const disable2faSchema = z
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

  const parsed = disable2faSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const reason = parsed.data?.reason || undefined;
  const result = await removeTwoFactorForUser({
    database: db,
    targetUserId: id,
    actorUserId: guard.session.user.id,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await guard.recordAudit(request, {
    action: "user.two_factor_removed",
    category: "users",
    severity: "critical",
    targetType: "user",
    targetId: result.target.id,
    targetLabel: result.target.email,
    metadata: {
      ...(reason ? { reason } : { reason: "Lost authenticator device recovery" }),
    },
  });

  return NextResponse.json({
    ok: true,
    twoFactorEnabled: false,
  });
}
