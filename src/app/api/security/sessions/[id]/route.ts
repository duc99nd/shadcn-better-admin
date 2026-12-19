import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { session as sessionTable } from "@/db/schema";
import { requireNonImpersonatedSession, verifySameOrigin } from "@/lib/auth-guard";
import { parseUserAgent } from "@/lib/utils";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireNonImpersonatedSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Missing session ID" }, { status: 400 });
  }

  if (id === guard.session.session.id) {
    return NextResponse.json(
      { error: "Cannot revoke your current session here. Use Sign Out instead." },
      { status: 400 }
    );
  }

  const [existing] = await db
    .select({
      id: sessionTable.id,
      userAgent: sessionTable.userAgent,
      ipAddress: sessionTable.ipAddress,
    })
    .from(sessionTable)
    .where(and(eq(sessionTable.id, id), eq(sessionTable.userId, guard.session.user.id)))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  await db
    .delete(sessionTable)
    .where(and(eq(sessionTable.id, existing.id), eq(sessionTable.userId, guard.session.user.id)));

  const parsedDevice = parseUserAgent(existing.userAgent);
  await guard.recordAudit(request, {
    action: "session.revoked",
    category: "session",
    severity: "warning",
    targetType: "session",
    targetId: existing.id,
    targetLabel: `${parsedDevice.browser} on ${parsedDevice.os}`,
    metadata: {
      scope: "single_session",
      revokedDevice: `${parsedDevice.browser} on ${parsedDevice.os}`,
      revokedIp: existing.ipAddress ?? "unknown",
    },
  });

  return NextResponse.json({ revoked: true, id: existing.id });
}
