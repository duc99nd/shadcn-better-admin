import { count, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, session, user } from "@/db/schema";

export interface DailyActivityPoint {
  date: string;
  label: string;
  signIns: number;
  securityChanges: number;
  alerts: number;
}

export interface RoleBreakdownPoint {
  role: string;
  label: string;
  count: number;
  twoFactorEnabled: number;
}

export interface OverviewMetrics {
  kpis: {
    totalUsers: number;
    newUsersLast7d: number;
    newUsersDeltaPct: number;
    twoFactorEnabledUsers: number;
    activeUsers: number;
    twoFactorAdoptionPct: number;
    activeSessions: number;
    activeSessionUsers: number;
    auditEventsLast7d: number;
    auditEventsDeltaPct: number;
    alertEventsLast7d: number;
  };
  activitySeries: DailyActivityPoint[];
  roleBreakdown: RoleBreakdownPoint[];
  recentEvents: Array<{
    id: string;
    action: string;
    category: string;
    severity: string;
    actorName: string;
    actorEmail: string;
    targetLabel: string | null;
    ipAddress: string | null;
    createdAt: string;
  }>;
}

function calcDeltaPct(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 100);
}

export async function getOverviewMetrics(): Promise<OverviewMetrics> {
  const now = new Date();
  const nowMs = now.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const sevenDaysAgoMs = nowMs - 7 * dayMs;
  const fourteenDaysAgoMs = nowMs - 14 * dayMs;

  const [allUsers, activeSessionRows, recent14dEvents, latestAuditRows] = await Promise.all([
    db
      .select({
        id: user.id,
        role: user.role,
        banned: user.banned,
        twoFactorEnabled: user.twoFactorEnabled,
        createdAt: user.createdAt,
      })
      .from(user),
    db
      .select({
        id: session.id,
        userId: session.userId,
      })
      .from(session)
      .where(gt(session.expiresAt, now)),
    db
      .select({
        action: auditLog.action,
        category: auditLog.category,
        severity: auditLog.severity,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .where(gt(auditLog.createdAt, new Date(fourteenDaysAgoMs))),
    db
      .select({
        id: auditLog.id,
        action: auditLog.action,
        category: auditLog.category,
        severity: auditLog.severity,
        actorName: auditLog.actorName,
        actorEmail: auditLog.actorEmail,
        targetLabel: auditLog.targetLabel,
        ipAddress: auditLog.ipAddress,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .orderBy(desc(auditLog.createdAt))
      .limit(8),
  ]);

  const totalUsers = allUsers.length;
  const activeUsers = allUsers.filter((u) => !u.banned).length;
  const twoFactorEnabledUsers = allUsers.filter((u) => !u.banned && u.twoFactorEnabled).length;
  const twoFactorAdoptionPct =
    activeUsers > 0 ? Math.round((twoFactorEnabledUsers / activeUsers) * 100) : 0;

  let newUsersLast7d = 0;
  let newUsersPrev7d = 0;
  const roleMap = new Map<string, { count: number; twoFactorEnabled: number }>([
    ["admin", { count: 0, twoFactorEnabled: 0 }],
    ["editor", { count: 0, twoFactorEnabled: 0 }],
    ["viewer", { count: 0, twoFactorEnabled: 0 }],
  ]);

  for (const u of allUsers) {
    const createdMs = u.createdAt.getTime();
    if (createdMs >= sevenDaysAgoMs) {
      newUsersLast7d += 1;
    } else if (createdMs >= fourteenDaysAgoMs) {
      newUsersPrev7d += 1;
    }

    const bucketKey = roleMap.has(u.role) ? u.role : "viewer";
    const bucket = roleMap.get(bucketKey)!;
    bucket.count += 1;
    if (u.twoFactorEnabled) {
      bucket.twoFactorEnabled += 1;
    }
  }

  const distinctSessionUsers = new Set(activeSessionRows.map((s) => s.userId)).size;

  // Build 14-day bucket map
  const dailyBuckets = new Map<string, DailyActivityPoint>();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const dayDate = new Date(nowMs - offset * dayMs);
    const isoDay = dayDate.toISOString().slice(0, 10);
    const label = dayDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    dailyBuckets.set(isoDay, {
      date: isoDay,
      label,
      signIns: 0,
      securityChanges: 0,
      alerts: 0,
    });
  }

  let auditEventsLast7d = 0;
  let auditEventsPrev7d = 0;
  let alertEventsLast7d = 0;

  for (const ev of recent14dEvents) {
    const evMs = ev.createdAt.getTime();
    if (evMs >= sevenDaysAgoMs) {
      auditEventsLast7d += 1;
      if (ev.severity === "warning" || ev.severity === "critical") {
        alertEventsLast7d += 1;
      }
    } else {
      auditEventsPrev7d += 1;
    }

    const isoDay = ev.createdAt.toISOString().slice(0, 10);
    const bucket = dailyBuckets.get(isoDay);
    if (!bucket) continue;

    if (ev.action === "auth.sign_in" || ev.action === "auth.sign_up") {
      bucket.signIns += 1;
    } else if (
      ev.severity === "critical" ||
      ev.action === "auth.sign_in_failed" ||
      ev.action === "security.2fa_failed"
    ) {
      bucket.alerts += 1;
    } else {
      bucket.securityChanges += 1;
    }
  }

  const roleLabels: Record<string, string> = {
    admin: "Admin",
    editor: "Editor",
    viewer: "Viewer",
  };

  const roleBreakdown: RoleBreakdownPoint[] = ["admin", "editor", "viewer"].map((roleKey) => {
    const entry = roleMap.get(roleKey) ?? { count: 0, twoFactorEnabled: 0 };
    return {
      role: roleKey,
      label: roleLabels[roleKey] ?? roleKey,
      count: entry.count,
      twoFactorEnabled: entry.twoFactorEnabled,
    };
  });

  return {
    kpis: {
      totalUsers,
      newUsersLast7d,
      newUsersDeltaPct: calcDeltaPct(newUsersLast7d, newUsersPrev7d),
      twoFactorEnabledUsers,
      activeUsers,
      twoFactorAdoptionPct,
      activeSessions: activeSessionRows.length,
      activeSessionUsers: distinctSessionUsers,
      auditEventsLast7d,
      auditEventsDeltaPct: calcDeltaPct(auditEventsLast7d, auditEventsPrev7d),
      alertEventsLast7d,
    },
    activitySeries: Array.from(dailyBuckets.values()),
    roleBreakdown,
    recentEvents: latestAuditRows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

export async function getActiveSessionCountForUser(userId: string): Promise<number> {
  const [row] = await db.select({ total: count() }).from(session).where(eq(session.userId, userId));
  return row?.total ?? 0;
}
