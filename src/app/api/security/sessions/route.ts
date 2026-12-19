import { NextResponse } from "next/server";
import { and, desc, eq, gt, ne } from "drizzle-orm";
import { db } from "@/db";
import { session as sessionTable } from "@/db/schema";
import {
  requireActiveSession,
  requireNonImpersonatedSession,
  verifySameOrigin,
} from "@/lib/auth-guard";

export async function GET() {
  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  const now = new Date();
  const rows = await db
    .select({
      id: sessionTable.id,
      ipAddress: sessionTable.ipAddress,
      userAgent: sessionTable.userAgent,
      createdAt: sessionTable.createdAt,
      updatedAt: sessionTable.updatedAt,
      expiresAt: sessionTable.expiresAt,
    })
    .from(sessionTable)
    .where(and(eq(sessionTable.userId, guard.session.user.id), gt(sessionTable.expiresAt, now)))
    .orderBy(desc(sessionTable.updatedAt));

  return NextResponse.json({
    sessions: rows.map((row) => ({
      id: row.id,
      isCurrent: row.id === guard.session.session.id,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    })),
  });
}

export async function DELETE(request: Request) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireNonImpersonatedSession();
  if (!guard.ok) {
    return guard.response;
  }

  const otherSessions = await db
    .select({ id: sessionTable.id })
    .from(sessionTable)
    .where(
      and(
        eq(sessionTable.userId, guard.session.user.id),
        ne(sessionTable.id, guard.session.session.id)
      )
    );

  if (otherSessions.length > 0) {
    await db
      .delete(sessionTable)
      .where(
        and(
          eq(sessionTable.userId, guard.session.user.id),
          ne(sessionTable.id, guard.session.session.id)
        )
      );
  }

  await guard.recordAudit(request, {
    action: "session.revoked_others",
    category: "session",
    severity: "warning",
    targetType: "session",
    targetId: null,
    targetLabel: guard.session.user.email,
    metadata: { revokedCount: otherSessions.length },
  });

  return NextResponse.json({ revokedCount: otherSessions.length });
}
