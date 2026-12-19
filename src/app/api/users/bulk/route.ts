import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { session as sessionTable, user } from "@/db/schema";
import { assertAdminsRemain, LastAdminError } from "@/lib/admin-invariants";
import { requireAdminSession, verifySameOrigin } from "@/lib/auth-guard";
import { APP_ROLES } from "@/lib/permissions";

const bulkSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set_role"),
    userIds: z.array(z.string().min(1)).min(1).max(50),
    role: z.enum(APP_ROLES),
  }),
  z.object({
    action: z.literal("ban"),
    userIds: z.array(z.string().min(1)).min(1).max(50),
    banReason: z.string().trim().max(240).optional(),
  }),
  z.object({
    action: z.literal("unban"),
    userIds: z.array(z.string().min(1)).min(1).max(50),
  }),
]);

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

  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid bulk request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const uniqueRequestedIds = Array.from(new Set(parsed.data.userIds));
  const now = new Date();

  if (parsed.data.action === "set_role") {
    const nextRole = parsed.data.role;
    // Check last-admin invariant against the requested IDs before filtering self so attempting
    // to demote all active admins returns 409 Conflict consistently.
    if (nextRole !== "admin") {
      try {
        await db.transaction(async (tx) => {
          await assertAdminsRemain(tx, uniqueRequestedIds);
        });
      } catch (error) {
        if (error instanceof LastAdminError) {
          return NextResponse.json({ error: error.message }, { status: 409 });
        }
        throw error;
      }
    }

    const safeIds = uniqueRequestedIds.filter((uid) => uid !== guard.session.user.id);
    if (safeIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one other user to perform this bulk action." },
        { status: 400 }
      );
    }

    try {
      await db.transaction(async (tx) => {
        if (nextRole !== "admin") {
          await assertAdminsRemain(tx, safeIds);
        }
        await tx
          .update(user)
          .set({ role: nextRole, updatedAt: now })
          .where(inArray(user.id, safeIds));
      });
    } catch (error) {
      if (error instanceof LastAdminError) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      throw error;
    }

    await guard.recordAudit(request, {
      action: "user.bulk_updated",
      category: "users",
      severity: "warning",
      targetType: "user",
      targetLabel: `${safeIds.length} users`,
      metadata: {
        operation: "set_role",
        role: nextRole,
        affectedCount: safeIds.length,
        userIds: safeIds,
      },
    });

    return NextResponse.json({ affectedCount: safeIds.length });
  }

  if (parsed.data.action === "ban") {
    // Reject immediately with 409 if the requested set removes every remaining active admin.
    try {
      await db.transaction(async (tx) => {
        await assertAdminsRemain(tx, uniqueRequestedIds);
      });
    } catch (error) {
      if (error instanceof LastAdminError) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      throw error;
    }

    const safeIds = uniqueRequestedIds.filter((uid) => uid !== guard.session.user.id);
    if (safeIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one other user to perform this bulk action." },
        { status: 400 }
      );
    }

    const reason = parsed.data.banReason?.trim() || "Bulk suspension by administrator";
    try {
      await db.transaction(async (tx) => {
        await assertAdminsRemain(tx, safeIds);
        await tx
          .update(user)
          .set({ banned: true, banReason: reason, banExpires: null, updatedAt: now })
          .where(inArray(user.id, safeIds));
        await tx.delete(sessionTable).where(inArray(sessionTable.userId, safeIds));
      });
    } catch (error) {
      if (error instanceof LastAdminError) {
        return NextResponse.json({ error: error.message }, { status: 409 });
      }
      throw error;
    }

    await guard.recordAudit(request, {
      action: "user.bulk_updated",
      category: "users",
      severity: "critical",
      targetType: "user",
      targetLabel: `${safeIds.length} users`,
      metadata: {
        operation: "ban",
        banReason: reason,
        affectedCount: safeIds.length,
        userIds: safeIds,
        sessionsRevoked: true,
      },
    });

    return NextResponse.json({ affectedCount: safeIds.length });
  }

  const safeIds = uniqueRequestedIds.filter((uid) => uid !== guard.session.user.id);
  if (safeIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least one other user to perform this bulk action." },
      { status: 400 }
    );
  }

  await db.transaction(async (tx) => {
    await tx
      .update(user)
      .set({ banned: false, banReason: null, banExpires: null, updatedAt: now })
      .where(inArray(user.id, safeIds));
  });

  await guard.recordAudit(request, {
    action: "user.bulk_updated",
    category: "users",
    severity: "info",
    targetType: "user",
    targetLabel: `${safeIds.length} users`,
    metadata: {
      operation: "unban",
      affectedCount: safeIds.length,
      userIds: safeIds,
    },
  });

  return NextResponse.json({ affectedCount: safeIds.length });
}
