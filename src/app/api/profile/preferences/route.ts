import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { userPreference } from "@/db/schema";
import { requireActiveSession, verifySameOrigin } from "@/lib/auth-guard";

const preferencesSchema = z.object({
  density: z.enum(["comfortable", "compact"]),
});

export async function PATCH(request: Request) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = preferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid density value", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const now = new Date();
  await db
    .insert(userPreference)
    .values({
      userId: guard.session.user.id,
      density: parsed.data.density,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: userPreference.userId,
      set: {
        density: parsed.data.density,
        updatedAt: now,
      },
    });

  await guard.recordAudit(request, {
    action: "profile.updated",
    category: "profile",
    severity: "info",
    targetType: "user",
    targetId: guard.session.user.id,
    targetLabel: guard.session.user.email,
    metadata: { density: parsed.data.density },
  });

  return NextResponse.json({ density: parsed.data.density });
}
