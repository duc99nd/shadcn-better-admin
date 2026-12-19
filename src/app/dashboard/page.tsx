import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  FileClock,
  KeyRound,
  MonitorSmartphone,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { getDbDialectLabel } from "@/db/dialect";
import { getAuditActionLabel } from "@/lib/audit";
import { getServerSession } from "@/lib/auth";
import { getOverviewMetrics } from "@/lib/dashboard-queries";
import { isDemoMode } from "@/lib/env";
import { canInspectAuditLogs, canManageUsers } from "@/lib/permissions";
import { formatRelativeTime } from "@/lib/utils";
import { OverviewCharts } from "@/components/dashboard/overview-charts";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = {
  title: "Overview",
};

function severityBadgeVariant(severity: string): "info" | "warning" | "destructive" {
  if (severity === "critical") return "destructive";
  if (severity === "warning") return "warning";
  return "info";
}

function DeltaPill({ value, suffix }: { value: number; suffix: string }) {
  const positive = value >= 0;
  return (
    <span
      className={
        positive
          ? "inline-flex items-center gap-1 rounded border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--status-success-fg)] tabular-nums"
          : "inline-flex items-center gap-1 rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--status-warning-fg)] tabular-nums"
      }
    >
      {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {positive ? `+${value}%` : `${value}%`} {suffix}
    </span>
  );
}

export default async function DashboardOverviewPage() {
  const [session, metrics] = await Promise.all([getServerSession(), getOverviewMetrics()]);
  const isAdmin = canManageUsers(session?.user.role);
  const canInspectAudit = canInspectAuditLogs(session?.user.role);
  const twoFactorActive = Boolean(session?.user.twoFactorEnabled);
  const demoMode = isDemoMode();
  const dbLabel = getDbDialectLabel();

  return (
    <div className="space-y-5">
      <PageHeader
        title="Overview"
        description="Real-time identity posture, RBAC coverage, active sessions, and security audit activity."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/audit-logs">
                <FileClock className="h-3.5 w-3.5" />
                Audit trail
              </Link>
            </Button>
            {isAdmin && (
              <Button asChild size="sm">
                <Link href="/dashboard/users?action=create">
                  <UserPlus className="h-3.5 w-3.5" />
                  Invite user
                </Link>
              </Button>
            )}
          </>
        }
      />

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="density-card space-y-2.5">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium tracking-[0.04em] uppercase">Total Users</span>
              <Users className="h-4 w-4" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[28px] leading-8 font-semibold tracking-[-0.025em] text-foreground tabular-nums">
                {metrics.kpis.totalUsers}
              </span>
              <DeltaPill value={metrics.kpis.newUsersDeltaPct} suffix="7d" />
            </div>
            <p className="text-xs text-muted-foreground">
              <span className="font-mono text-foreground tabular-nums">
                +{metrics.kpis.newUsersLast7d}
              </span>{" "}
              joined in the last 7 days · {metrics.kpis.activeUsers} active
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="density-card space-y-2.5">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium tracking-[0.04em] uppercase">2FA Adoption</span>
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[28px] leading-8 font-semibold tracking-[-0.025em] text-foreground tabular-nums">
                {metrics.kpis.twoFactorAdoptionPct}%
              </span>
              <Badge variant={metrics.kpis.twoFactorAdoptionPct >= 60 ? "success" : "warning"}>
                {metrics.kpis.twoFactorEnabledUsers}/{metrics.kpis.activeUsers} active
              </Badge>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-signal transition-all"
                style={{ width: `${metrics.kpis.twoFactorAdoptionPct}%` }}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="density-card space-y-2.5">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium tracking-[0.04em] uppercase">
                Active Sessions
              </span>
              <MonitorSmartphone className="h-4 w-4" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[28px] leading-8 font-semibold tracking-[-0.025em] text-foreground tabular-nums">
                {metrics.kpis.activeSessions}
              </span>
              <Badge variant="secondary">Live DB</Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Across{" "}
              <span className="font-mono text-foreground tabular-nums">
                {metrics.kpis.activeSessionUsers}
              </span>{" "}
              authenticated account{metrics.kpis.activeSessionUsers === 1 ? "" : "s"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="density-card space-y-2.5">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-xs font-medium tracking-[0.04em] uppercase">
                Audit Events (7d)
              </span>
              <Activity className="h-4 w-4" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[28px] leading-8 font-semibold tracking-[-0.025em] text-foreground tabular-nums">
                {metrics.kpis.auditEventsLast7d}
              </span>
              <DeltaPill value={metrics.kpis.auditEventsDeltaPct} suffix="7d" />
            </div>
            <p className="text-xs text-muted-foreground">
              <span className="font-mono text-[var(--status-warning-fg)] tabular-nums">
                {metrics.kpis.alertEventsLast7d}
              </span>{" "}
              warning or critical security alerts
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <OverviewCharts
        activitySeries={metrics.activitySeries}
        roleBreakdown={metrics.roleBreakdown}
      />

      {/* Recent Security Events + Quick Actions */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <Card className="xl:col-span-8">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div className="space-y-0.5">
              <CardTitle>Recent Security &amp; Audit Events</CardTitle>
              <CardDescription>
                Latest authentication, RBAC, and session lifecycle actions recorded in {dbLabel}
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link href="/dashboard/audit-logs">
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="px-0 pb-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Event</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead className="hidden md:table-cell">Target</TableHead>
                  <TableHead className="hidden sm:table-cell">IP</TableHead>
                  <TableHead className="pr-5 text-right">Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {metrics.recentEvents.map((ev) => (
                  <TableRow key={ev.id}>
                    <TableCell className="pl-5">
                      <div className="flex items-center gap-2">
                        <Badge variant={severityBadgeVariant(ev.severity)}>
                          {getAuditActionLabel(ev.action)}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">{ev.actorName}</p>
                        <p className="truncate font-mono text-[11.5px] text-muted-foreground">
                          {ev.actorEmail}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell className="hidden max-w-[180px] truncate font-mono text-xs text-muted-foreground md:table-cell">
                      {ev.targetLabel ?? "—"}
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs text-muted-foreground tabular-nums sm:table-cell">
                      {canInspectAudit ? (ev.ipAddress ?? "—") : "Redacted"}
                    </TableCell>
                    <TableCell className="pr-5 text-right font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                      {formatRelativeTime(ev.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div className="space-y-4 xl:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Quick Actions</CardTitle>
              <CardDescription>Jump directly to common administrative workflows</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Link
                href="/dashboard/users"
                className="flex items-center justify-between rounded-md border border-border p-3 transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-surface-subtle text-foreground ring-1 ring-border">
                    <Users className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[13px] font-medium text-foreground">
                      Manage Users &amp; RBAC
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Roles, bans, search &amp; bulk updates
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>

              <Link
                href="/dashboard/settings/security"
                className="flex items-center justify-between rounded-md border border-border p-3 transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-surface-subtle text-foreground ring-1 ring-border">
                    {twoFactorActive ? (
                      <ShieldCheck className="h-4 w-4 text-[var(--status-success-fg)]" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-[var(--status-warning-fg)]" />
                    )}
                  </span>
                  <div>
                    <p className="text-[13px] font-medium text-foreground">
                      2FA &amp; Active Sessions
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {twoFactorActive
                        ? "TOTP enabled · manage backup codes"
                        : "Enable TOTP authenticator protection"}
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>

              <Link
                href="/dashboard/audit-logs"
                className="flex items-center justify-between rounded-md border border-border p-3 transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-surface-subtle text-foreground ring-1 ring-border">
                    <FileClock className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[13px] font-medium text-foreground">Inspect Audit Trail</p>
                    <p className="text-xs text-muted-foreground">
                      Filter events &amp; inspect JSON payloads
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>

              <Link
                href="/dashboard/settings/profile"
                className="flex items-center justify-between rounded-md border border-border p-3 transition-colors hover:bg-accent/50"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md bg-surface-subtle text-foreground ring-1 ring-border">
                    <SlidersHorizontal className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[13px] font-medium text-foreground">Profile &amp; Density</p>
                    <p className="text-xs text-muted-foreground">
                      Theme, avatar &amp; compact mode
                    </p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[13.5px]">
                <KeyRound className="h-3.5 w-3.5 text-signal" />
                Runtime Security Posture
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Auth Engine</span>
                <span className="font-mono text-foreground">Better Auth v1.7</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Session Validation</span>
                <span className="font-mono text-[var(--status-success-fg)]">Authoritative DB</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Database Adapter</span>
                <span className="font-mono text-foreground">Drizzle · {dbLabel}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Demo Autofill</span>
                <Badge variant={demoMode ? "warning" : "success"}>
                  {demoMode ? "DEMO_MODE=true" : "Production"}
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
