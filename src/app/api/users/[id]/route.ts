import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { session as sessionTable, user } from "@/db/schema";
import { assertAdminsRemain, LastAdminError } from "@/lib/admin-invariants";
import { requireAdminSession, verifySameOrigin } from "@/lib/auth-guard";
import { APP_ROLES } from "@/lib/permissions";
import { loadUserDetail } from "@/lib/user-recovery";

const patchUserSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_role"),
    role: z.enum(APP_ROLES),
  }),
  z.object({
    action: z.literal("ban"),
    banReason: z.string().trim().max(240).optional(),
  }),
  z.object({
    action: z.literal("unban"),
  }),
]);

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdminSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing user ID" }, { status: 400 });
  }

  const detail = await loadUserDetail(db, id);
  if (!detail) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json(detail);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = patchUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const [target] = await db
    .select({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      banned: user.banned,
    })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const isSelf = target.id === guard.session.user.id;
  const now = new Date();

  if (parsed.data.action === "set_role") {
    const nextRole = parsed.data.role;
    const demotingActiveAdmin = target.role === "admin" && !target.banned && nextRole !== "admin";

    if (!demotingActiveAdmin && isSelf && nextRole !== "admin") {
      return NextResponse.json(
        { error: "You cannot demote your own administrator account." },
        { status: 400 }
      );
    }

    try {
      await db.transaction(async (tx) => {
        if (demotingActiveAdmin) {
          await assertAdminsRemain(tx, [target.id]);
        }
        if (isSelf && nextRole !== "admin") {
          throw new Error("SELF_DEMOTE");
        }
        await tx.update(user).set({ role: nextRole, updatedAt: now }).where(eq(user.id, target.id));
      });
    } catch (error) {
      if (error instanceof LastAdminError) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      if (error instanceof Error && error.message === "SELF_DEMOTE") {
        return NextResponse.json(
          { error: "You cannot demote your own administrator account." },
          { status: 400 }
        );
      }
      throw error;
    }

    await guard.recordAudit(request, {
      action: "user.role_updated",
      category: "users",
      severity: "warning",
      targetType: "user",
      targetId: target.id,
      targetLabel: target.email,
      metadata: {
        previousRole: target.role,
        role: nextRole,
      },
    });

    return NextResponse.json({ id: target.id, role: nextRole });
  }

  if (parsed.data.action === "ban") {
    const banningActiveAdmin = target.role === "admin" && !target.banned;
    const reason = parsed.data.banReason?.trim() || "Suspended by administrator";

    try {
      await db.transaction(async (tx) => {
        if (banningActiveAdmin) {
          await assertAdminsRemain(tx, [target.id]);
        }
        if (isSelf) {
          throw new Error("SELF_BAN");
        }
        await tx
          .update(user)
          .set({
            banned: true,
            banReason: reason,
            banExpires: null,
            updatedAt: now,
          })
          .where(eq(user.id, target.id));

        // Immediately terminate all active sessions for the banned user inside the same transaction.
        await tx.delete(sessionTable).where(eq(sessionTable.userId, target.id));
      });
    } catch (error) {
      if (error instanceof LastAdminError) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      if (error instanceof Error && error.message === "SELF_BAN") {
        return NextResponse.json(
          { error: "You cannot suspend your own active account." },
          { status: 400 }
        );
      }
      throw error;
    }

    await guard.recordAudit(request, {
      action: "user.banned",
      category: "users",
      severity: "critical",
      targetType: "user",
      targetId: target.id,
      targetLabel: target.email,
      metadata: {
        banReason: reason,
        sessionsRevoked: true,
      },
    });

    return NextResponse.json({ id: target.id, banned: true, banReason: reason });
  }

  await db.transaction(async (tx) => {
    await tx
      .update(user)
      .set({
        banned: false,
        banReason: null,
        banExpires: null,
        updatedAt: now,
      })
      .where(eq(user.id, target.id));
  });

  await guard.recordAudit(request, {
    action: "user.unbanned",
    category: "users",
    severity: "info",
    targetType: "user",
    targetId: target.id,
    targetLabel: target.email,
  });

  return NextResponse.json({ id: target.id, banned: false });
}
