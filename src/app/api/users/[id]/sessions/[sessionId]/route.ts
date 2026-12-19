import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { session as sessionTable, user } from "@/db/schema";
import { requireAdminSession, verifySameOrigin } from "@/lib/auth-guard";

type RouteContext = { params: Promise<{ id: string; sessionId: string }> };

export async function DELETE(request: Request, context: RouteContext) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireAdminSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { id, sessionId } = await context.params;
  if (!id || !sessionId) {
    return NextResponse.json({ error: "Missing user ID or session ID" }, { status: 400 });
  }

  if (sessionId === guard.session.session.id) {
    return NextResponse.json(
      { error: "Cannot revoke your currently active session. Use Sign out instead." },
      { status: 400 }
    );
  }

  const [target] = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const [existingSession] = await db
    .select({
      id: sessionTable.id,
      ipAddress: sessionTable.ipAddress,
    })
    .from(sessionTable)
    .where(and(eq(sessionTable.id, sessionId), eq(sessionTable.userId, target.id)))
    .limit(1);

  if (!existingSession) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  await db
    .delete(sessionTable)
    .where(and(eq(sessionTable.id, sessionId), eq(sessionTable.userId, target.id)));

  await guard.recordAudit(request, {
    action: "user.sessions_revoked_by_admin",
    category: "users",
    severity: "warning",
    targetType: "user",
    targetId: target.id,
    targetLabel: target.email,
    metadata: {
      scope: "single_session",
      sessionId: existingSession.id,
      ipAddress: existingSession.ipAddress,
    },
  });

  return NextResponse.json({ revoked: true, sessionId: existingSession.id });
}
