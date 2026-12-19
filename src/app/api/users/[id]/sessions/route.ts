import { NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { session as sessionTable, user } from "@/db/schema";
import { requireAdminSession, verifySameOrigin } from "@/lib/auth-guard";

type RouteContext = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, context: RouteContext) {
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

  const [target] = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const isSelf = target.id === guard.session.user.id;
  const whereClause = isSelf
    ? and(eq(sessionTable.userId, target.id), ne(sessionTable.id, guard.session.session.id))
    : eq(sessionTable.userId, target.id);

  let revokedCount = 0;
  await db.transaction(async (tx) => {
    const existing = await tx.select({ id: sessionTable.id }).from(sessionTable).where(whereClause);
    revokedCount = existing.length;
    if (revokedCount > 0) {
      await tx.delete(sessionTable).where(whereClause);
    }
  });

  await guard.recordAudit(request, {
    action: "user.sessions_revoked_by_admin",
    category: "users",
    severity: "warning",
    targetType: "user",
    targetId: target.id,
    targetLabel: target.email,
    metadata: {
      scope: isSelf ? "other_sessions" : "all_sessions",
      revokedCount,
    },
  });

  return NextResponse.json({ revokedCount });
}
