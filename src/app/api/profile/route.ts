import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { user } from "@/db/schema";
import { requireActiveSession, verifySameOrigin } from "@/lib/auth-guard";

const safeAvatarUrlSchema = z
  .string()
  .trim()
  .max(512)
  .refine((val) => {
    if (!val) return true;
    try {
      const parsed = new URL(val);
      return parsed.protocol === "https:";
    } catch {
      return false;
    }
  }, "Avatar URL must use https://");

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2, "Display name must be at least 2 characters").max(80),
  image: safeAvatarUrlSchema.optional().default(""),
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

  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid profile data",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const nextImage = parsed.data.image ? parsed.data.image : null;
  await db
    .update(user)
    .set({
      name: parsed.data.name,
      image: nextImage,
      updatedAt: new Date(),
    })
    .where(eq(user.id, guard.session.user.id));

  await guard.recordAudit(request, {
    action: "profile.updated",
    category: "profile",
    severity: "info",
    actorNameOverride: parsed.data.name,
    targetType: "user",
    targetId: guard.session.user.id,
    targetLabel: guard.session.user.email,
    metadata: {
      fields: nextImage !== guard.session.user.image ? ["name", "image"] : ["name"],
    },
  });

  return NextResponse.json({
    name: parsed.data.name,
    image: nextImage,
  });
}
