"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Copy,
  Eye,
  KeyRound,
  Loader2,
  LogOut,
  MailCheck,
  MailWarning,
  Monitor,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  UserCheck,
  UserCog,
} from "lucide-react";
import { toast } from "sonner";
import { getApiKeyStatus, type ApiKeyItem } from "@/lib/api-key-constants";
import { getAuditActionLabel } from "@/lib/audit-constants";
import { ROLE_META } from "@/lib/permissions";
import type {
  UserDetailAuditEvent,
  UserDetailPayload,
  UserDetailSession,
} from "@/lib/user-recovery";
import { formatDateTime, formatRelativeTime, getInitials, parseUserAgent } from "@/lib/utils";
import { PageHeader } from "@/components/shell/page-header";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BanUserDialog, ChangeRoleDialog, type UserRow } from "@/components/users/user-dialogs";

interface UserDetailViewProps {
  initialData: UserDetailPayload;
  currentUserId: string;
  currentSessionId: string;
}

function severityVariant(severity: string): "info" | "warning" | "destructive" | "secondary" {
  if (severity === "critical") return "destructive";
  if (severity === "warning") return "warning";
  if (severity === "info") return "info";
  return "secondary";
}

function getImpersonator(metadata: Record<string, unknown>): { id: string; email: string } | null {
  const raw = metadata.impersonatedBy;
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    if (typeof rec.email === "string" && rec.email.length > 0) {
      return {
        id: typeof rec.id === "string" ? rec.id : "",
        email: rec.email,
      };
    }
  }
  return null;
}

export function UserDetailView({
  initialData,
  currentUserId,
  currentSessionId,
}: UserDetailViewProps) {
  const [data, setData] = React.useState<UserDetailPayload>(initialData);
  const [refreshing, setRefreshing] = React.useState(false);

  const [roleDialogOpen, setRoleDialogOpen] = React.useState(false);
  const [banDialogOpen, setBanDialogOpen] = React.useState(false);

  const [forceResetOpen, setForceResetOpen] = React.useState(false);
  const [forceResetReason, setForceResetReason] = React.useState("");
  const [forceResetBusy, setForceResetBusy] = React.useState(false);

  const [disable2faOpen, setDisable2faOpen] = React.useState(false);
  const [disable2faReason, setDisable2faReason] = React.useState("");
  const [disable2faBusy, setDisable2faBusy] = React.useState(false);

  const [revokeSessionTarget, setRevokeSessionTarget] = React.useState<UserDetailSession | null>(
    null
  );
  const [revokeAllOpen, setRevokeAllOpen] = React.useState(false);
  const [sessionBusy, setSessionBusy] = React.useState(false);

  const [revokeApiKeyTarget, setRevokeApiKeyTarget] = React.useState<ApiKeyItem | null>(null);
  const [apiKeyBusy, setApiKeyBusy] = React.useState(false);

  const [selectedLog, setSelectedLog] = React.useState<UserDetailAuditEvent | null>(null);

  const targetUser = data.user;
  const isSelf = targetUser.id === currentUserId;
  const roleMeta = ROLE_META[targetUser.role];

  const userAsRow: UserRow = React.useMemo(
    () => ({
      id: targetUser.id,
      name: targetUser.name,
      email: targetUser.email,
      image: targetUser.image,
      role: targetUser.role,
      banned: targetUser.banned,
      banReason: targetUser.banReason,
      twoFactorEnabled: targetUser.twoFactorEnabled,
      emailVerified: targetUser.emailVerified,
      createdAt: targetUser.createdAt,
    }),
    [targetUser]
  );

  const refreshDetail = React.useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch(`/api/users/${targetUser.id}`, { cache: "no-store" });
      if (!response.ok) {
        toast.error("Failed to refresh user details.");
        return;
      }
      const next = (await response.json()) as UserDetailPayload;
      setData(next);
    } catch {
      toast.error("Network error while refreshing user details.");
    } finally {
      setRefreshing(false);
    }
  }, [targetUser.id]);

  async function handleForcePasswordReset() {
    setForceResetBusy(true);
    try {
      const response = await fetch(`/api/users/${targetUser.id}/force-reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(forceResetReason.trim() ? { reason: forceResetReason.trim() } : {}),
      });
      const json = (await response.json()) as {
        error?: string;
        revokedSessionsCount?: number;
      };
      if (!response.ok) {
        toast.error(json.error ?? "Failed to force password reset.");
        return;
      }

      toast.success(
        `Password reset email sent to ${targetUser.email} (${json.revokedSessionsCount ?? 0} session(s) revoked).`
      );
      setForceResetOpen(false);
      setForceResetReason("");
      await refreshDetail();
    } catch {
      toast.error("Network error while forcing password reset.");
    } finally {
      setForceResetBusy(false);
    }
  }

  async function handleDisableTwoFactor() {
    setDisable2faBusy(true);
    try {
      const response = await fetch(`/api/users/${targetUser.id}/disable-2fa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(disable2faReason.trim() ? { reason: disable2faReason.trim() } : {}),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(json.error ?? "Failed to remove two-factor authentication.");
        return;
      }

      toast.success(`Removed 2FA for ${targetUser.name} and recorded a critical audit event.`);
      setDisable2faOpen(false);
      setDisable2faReason("");
      await refreshDetail();
    } catch {
      toast.error("Network error while removing 2FA.");
    } finally {
      setDisable2faBusy(false);
    }
  }

  async function handleRevokeSingleSession() {
    if (!revokeSessionTarget) return;
    setSessionBusy(true);
    try {
      const response = await fetch(
        `/api/users/${targetUser.id}/sessions/${revokeSessionTarget.id}`,
        { method: "DELETE" }
      );
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(json.error ?? "Failed to revoke session.");
        return;
      }
      toast.success("Session revoked immediately.");
      setRevokeSessionTarget(null);
      await refreshDetail();
    } catch {
      toast.error("Network error while revoking session.");
    } finally {
      setSessionBusy(false);
    }
  }

  async function handleRevokeAllSessions() {
    setSessionBusy(true);
    try {
      const response = await fetch(`/api/users/${targetUser.id}/sessions`, {
        method: "DELETE",
      });
      const json = (await response.json()) as { error?: string; revokedCount?: number };
      if (!response.ok) {
        toast.error(json.error ?? "Failed to revoke sessions.");
        return;
      }
      toast.success(`Revoked ${json.revokedCount ?? 0} active session(s).`);
      setRevokeAllOpen(false);
      await refreshDetail();
    } catch {
      toast.error("Network error while revoking sessions.");
    } finally {
      setSessionBusy(false);
    }
  }

  async function handleRevokeApiKey() {
    if (!revokeApiKeyTarget) return;
    setApiKeyBusy(true);
    try {
      const response = await fetch(
        `/api/users/${targetUser.id}/api-keys/${revokeApiKeyTarget.id}`,
        { method: "DELETE" }
      );
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(json.error ?? "Failed to revoke API key.");
        return;
      }
      toast.success(`Revoked API key "${revokeApiKeyTarget.name}".`);
      setRevokeApiKeyTarget(null);
      await refreshDetail();
    } catch {
      toast.error("Network error while revoking API key.");
    } finally {
      setApiKeyBusy(false);
    }
  }

  function handleCopyMetadata(metadata: Record<string, unknown>) {
    void navigator.clipboard.writeText(JSON.stringify(metadata, null, 2));
    toast.success("Copied JSON metadata to clipboard.");
  }

  const revokableSessions = data.sessions.filter((s) => s.id !== currentSessionId);
  const selectedImpersonator = selectedLog ? getImpersonator(selectedLog.metadata) : null;

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/dashboard/users"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Users &amp; RBAC
        </Link>
      </div>

      <PageHeader
        title={targetUser.name}
        description={targetUser.email}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refreshDetail()}
              disabled={refreshing}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSelf}
              onClick={() => setRoleDialogOpen(true)}
            >
              <UserCog className="h-3.5 w-3.5" />
              Change role
            </Button>
            <Button
              type="button"
              variant={targetUser.banned ? "outline" : "destructive"}
              size="sm"
              disabled={isSelf}
              onClick={() => setBanDialogOpen(true)}
            >
              {targetUser.banned ? (
                <>
                  <UserCheck className="h-3.5 w-3.5" />
                  Restore access
                </>
              ) : (
                <>
                  <Ban className="h-3.5 w-3.5" />
                  Suspend user
                </>
              )}
            </Button>
          </>
        }
      />

      {/* Top 2-Column Grid: Account Profile + Recovery Controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <Avatar className="h-11 w-11 border border-border">
                {targetUser.image && <AvatarImage src={targetUser.image} alt={targetUser.name} />}
                <AvatarFallback className="text-sm font-medium">
                  {getInitials(targetUser.name, targetUser.email)}
                </AvatarFallback>
              </Avatar>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <CardTitle>{targetUser.name}</CardTitle>
                  {isSelf && <Badge variant="secondary">You</Badge>}
                </div>
                <CardDescription className="font-mono text-xs">{targetUser.email}</CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={roleMeta.badgeVariant}>{roleMeta.label}</Badge>
              {targetUser.banned ? (
                <Badge variant="destructive">Banned</Badge>
              ) : (
                <Badge variant="success">Active</Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-2">
              <div className="space-y-0.5">
                <dt className="text-muted-foreground">User ID</dt>
                <dd className="font-mono text-foreground">{targetUser.id}</dd>
              </div>

              <div className="space-y-0.5">
                <dt className="text-muted-foreground">Email Verification</dt>
                <dd className="pt-0.5">
                  {targetUser.emailVerified ? (
                    <Badge variant="success">
                      <MailCheck className="h-3 w-3" />
                      Verified
                    </Badge>
                  ) : (
                    <Badge variant="warning">
                      <MailWarning className="h-3 w-3" />
                      Unverified
                    </Badge>
                  )}
                </dd>
              </div>

              <div className="space-y-0.5">
                <dt className="text-muted-foreground">Two-Factor Authentication</dt>
                <dd className="pt-0.5">
                  {targetUser.twoFactorEnabled ? (
                    <Badge variant="success">
                      <ShieldCheck className="h-3 w-3" />
                      2FA Enabled
                    </Badge>
                  ) : (
                    <Badge variant="secondary">
                      <ShieldOff className="h-3 w-3" />
                      2FA Off
                    </Badge>
                  )}
                </dd>
              </div>

              <div className="space-y-0.5">
                <dt className="text-muted-foreground">Active Sessions</dt>
                <dd className="font-mono text-sm font-semibold text-foreground tabular-nums">
                  {data.sessions.length}
                </dd>
              </div>

              <div className="space-y-0.5">
                <dt className="text-muted-foreground">Created</dt>
                <dd className="font-mono text-foreground tabular-nums">
                  {formatDateTime(targetUser.createdAt)}
                </dd>
              </div>

              <div className="space-y-0.5">
                <dt className="text-muted-foreground">Last Updated</dt>
                <dd className="font-mono text-foreground tabular-nums">
                  {formatDateTime(targetUser.updatedAt)}
                </dd>
              </div>
            </dl>

            {targetUser.banned && targetUser.banReason && (
              <div className="flex items-start gap-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger-fg)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <span className="font-medium">Suspension reason: </span>
                  {targetUser.banReason}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Administrative Recovery Controls */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-muted-foreground" />
              Security Recovery Actions
            </CardTitle>
            <CardDescription>
              High-impact account interventions. Every action is recorded in the audit log with
              critical severity.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border border-border bg-surface-subtle p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-[13px] font-medium text-foreground">Force password reset</p>
                  <p className="text-xs text-muted-foreground">
                    Invalidates the current password, revokes every active session, and sends a
                    1-hour single-use recovery link by email.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  disabled={isSelf}
                  onClick={() => setForceResetOpen(true)}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Force reset
                </Button>
              </div>
            </div>

            <div className="rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/40 p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-[13px] font-medium text-foreground">
                    Remove 2FA (Lost device)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Clears TOTP secrets and backup codes when the user loses access to their
                    authenticator device.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="shrink-0"
                  disabled={isSelf || !targetUser.twoFactorEnabled}
                  onClick={() => setDisable2faOpen(true)}
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  Remove 2FA
                </Button>
              </div>
            </div>

            {isSelf && (
              <p className="text-xs text-muted-foreground">
                Self-service recovery actions are disabled here. Use{" "}
                <Link
                  href="/dashboard/settings/security"
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  Account Security
                </Link>{" "}
                to manage your own password and 2FA.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Active Sessions */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              Active Sessions
              <Badge variant="secondary" className="font-mono tabular-nums">
                {data.sessions.length}
              </Badge>
            </CardTitle>
            <CardDescription>
              Authoritative database sessions for this account. Revocation takes effect on the next
              request.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={revokableSessions.length === 0 || sessionBusy}
            onClick={() => setRevokeAllOpen(true)}
          >
            <LogOut className="h-3.5 w-3.5" />
            {isSelf ? "Revoke other sessions" : "Revoke all sessions"}
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Device &amp; Client</TableHead>
                <TableHead>IP Address</TableHead>
                <TableHead>Last Active</TableHead>
                <TableHead className="hidden md:table-cell">Expires</TableHead>
                <TableHead className="pr-4 text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.sessions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center text-xs text-muted-foreground">
                    No active sessions for this user.
                  </TableCell>
                </TableRow>
              ) : (
                data.sessions.map((sess) => {
                  const ua = parseUserAgent(sess.userAgent);
                  const isCurrent = sess.id === currentSessionId;
                  return (
                    <TableRow key={sess.id}>
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface-subtle text-muted-foreground">
                            {ua.deviceType === "mobile" ? (
                              <Smartphone className="h-4 w-4" />
                            ) : (
                              <Monitor className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-foreground">
                                {ua.browser} on {ua.os}
                              </span>
                              {isCurrent && <Badge variant="info">Current</Badge>}
                              {sess.impersonatedBy && <Badge variant="warning">Impersonated</Badge>}
                            </div>
                            <p className="font-mono text-[11px] text-muted-foreground">{sess.id}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        {sess.ipAddress ?? "—"}
                      </TableCell>
                      <TableCell>
                        <div className="font-mono text-xs text-foreground tabular-nums">
                          {formatRelativeTime(sess.updatedAt)}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {formatDateTime(sess.createdAt)}
                        </div>
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs text-muted-foreground tabular-nums md:table-cell">
                        {formatDateTime(sess.expiresAt)}
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isCurrent || sessionBusy}
                          onClick={() => setRevokeSessionTarget(sess)}
                        >
                          Revoke
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* API Keys */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            API Keys
            <Badge variant="secondary" className="font-mono tabular-nums">
              {data.apiKeys.filter((k) => getApiKeyStatus(k) === "active").length} active
            </Badge>
          </CardTitle>
          <CardDescription>
            Hashed Bearer tokens issued by this account. Administrators can revoke compromised keys
            immediately.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Name &amp; Prefix</TableHead>
                <TableHead>Scopes</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Last Used</TableHead>
                <TableHead className="pr-4 text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.apiKeys.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-20 text-center text-xs text-muted-foreground">
                    No API keys created for this user.
                  </TableCell>
                </TableRow>
              ) : (
                data.apiKeys.map((keyItem) => {
                  const status = getApiKeyStatus(keyItem);
                  return (
                    <TableRow key={keyItem.id}>
                      <TableCell className="pl-4">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{keyItem.name}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {keyItem.keyPrefix}••••••••
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {keyItem.scopes.map((scope) => (
                            <Badge
                              key={scope}
                              variant="secondary"
                              className="font-mono text-[11px]"
                            >
                              {scope}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        {status === "active" ? (
                          <Badge variant="success">Active</Badge>
                        ) : status === "expired" ? (
                          <Badge variant="warning">Expired</Badge>
                        ) : (
                          <Badge variant="secondary">Revoked</Badge>
                        )}
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs text-muted-foreground tabular-nums md:table-cell">
                        {keyItem.lastUsedAt ? formatRelativeTime(keyItem.lastUsedAt) : "Never"}
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={status === "revoked" || apiKeyBusy}
                          onClick={() => setRevokeApiKeyTarget(keyItem)}
                        >
                          {status === "revoked" ? "Revoked" : "Revoke key"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* User-Scoped Audit Trail */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            User Audit Trail
            <Badge variant="secondary" className="font-mono tabular-nums">
              {data.auditLogs.length}
            </Badge>
          </CardTitle>
          <CardDescription>
            Recent security and administrative events performed by or targeting this account.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Event</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead className="hidden md:table-cell">Target</TableHead>
                <TableHead className="hidden lg:table-cell">IP Address</TableHead>
                <TableHead>Timestamp</TableHead>
                <TableHead className="pr-4 text-right">Inspect</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.auditLogs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-xs text-muted-foreground">
                    No audit events recorded for this user yet.
                  </TableCell>
                </TableRow>
              ) : (
                data.auditLogs.map((log) => (
                  <TableRow
                    key={log.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedLog(log)}
                  >
                    <TableCell className="pl-4">
                      <div className="space-y-0.5">
                        <Badge variant={severityVariant(log.severity)}>
                          {getAuditActionLabel(log.action)}
                        </Badge>
                        <p className="font-mono text-[11px] text-muted-foreground">{log.action}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="truncate font-medium text-foreground">{log.actorName}</p>
                      <p className="truncate font-mono text-[11.5px] text-muted-foreground">
                        {log.actorEmail}
                      </p>
                    </TableCell>
                    <TableCell className="hidden max-w-[200px] truncate font-mono text-xs text-muted-foreground md:table-cell">
                      {log.targetLabel ?? "—"}
                    </TableCell>
                    <TableCell className="hidden font-mono text-xs text-muted-foreground tabular-nums lg:table-cell">
                      {log.ipAddress ?? "—"}
                    </TableCell>
                    <TableCell>
                      <p className="font-mono text-xs text-foreground tabular-nums">
                        {formatRelativeTime(log.createdAt)}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {formatDateTime(log.createdAt)}
                      </p>
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedLog(log);
                        }}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Inspect
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Role & Ban Dialogs */}
      <ChangeRoleDialog
        key={roleDialogOpen ? `role-${targetUser.id}-${targetUser.role}` : "role-closed"}
        user={roleDialogOpen ? userAsRow : null}
        onOpenChange={setRoleDialogOpen}
        onSuccess={() => void refreshDetail()}
      />
      <BanUserDialog
        user={banDialogOpen ? userAsRow : null}
        onOpenChange={setBanDialogOpen}
        onSuccess={() => void refreshDetail()}
      />

      {/* Force Password Reset AlertDialog */}
      <AlertDialog
        open={forceResetOpen}
        onOpenChange={(open) => {
          setForceResetOpen(open);
          if (!open) setForceResetReason("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Force password reset for {targetUser.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This immediately revokes all active sessions for{" "}
              <span className="font-mono text-foreground">{targetUser.email}</span>, clears their
              existing password, and emails a 1-hour single-use reset link.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="force-reset-reason">Reason (optional, recorded in audit log)</Label>
            <Input
              id="force-reset-reason"
              placeholder="e.g., Suspected credential exposure"
              value={forceResetReason}
              onChange={(e) => setForceResetReason(e.target.value)}
              disabled={forceResetBusy}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={forceResetBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={forceResetBusy}
              onClick={(event) => {
                event.preventDefault();
                void handleForcePasswordReset();
              }}
            >
              {forceResetBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Force reset &amp; revoke sessions
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Remove 2FA AlertDialog */}
      <AlertDialog
        open={disable2faOpen}
        onOpenChange={(open) => {
          setDisable2faOpen(open);
          if (!open) setDisable2faReason("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove 2FA for {targetUser.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Only perform this recovery action after verifying the user&apos;s identity. This
              deletes their TOTP secret and backup codes and logs a{" "}
              <span className="font-semibold text-[var(--status-danger-fg)]">critical</span> audit
              event.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="disable-2fa-reason">Recovery ticket / reason (audit log)</Label>
            <Input
              id="disable-2fa-reason"
              placeholder="e.g., Verified phone loss via IT-842"
              value={disable2faReason}
              onChange={(e) => setDisable2faReason(e.target.value)}
              disabled={disable2faBusy}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disable2faBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={disable2faBusy}
              onClick={(event) => {
                event.preventDefault();
                void handleDisableTwoFactor();
              }}
            >
              {disable2faBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Remove 2FA
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Revoke Single Session AlertDialog */}
      <AlertDialog
        open={Boolean(revokeSessionTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokeSessionTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this session?</AlertDialogTitle>
            <AlertDialogDescription>
              Session <span className="font-mono text-foreground">{revokeSessionTarget?.id}</span>{" "}
              will be signed out immediately on the next request.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sessionBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={sessionBusy}
              onClick={(event) => {
                event.preventDefault();
                void handleRevokeSingleSession();
              }}
            >
              {sessionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Revoke session
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Revoke All Sessions AlertDialog */}
      <AlertDialog open={revokeAllOpen} onOpenChange={setRevokeAllOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Revoke {revokableSessions.length} active session
              {revokableSessions.length === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isSelf
                ? "Every other device signed in to your account will be terminated immediately."
                : `${targetUser.name} will be signed out on all devices immediately and must re-authenticate.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sessionBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={sessionBusy}
              onClick={(event) => {
                event.preventDefault();
                void handleRevokeAllSessions();
              }}
            >
              {sessionBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Revoke all
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Revoke User API Key AlertDialog */}
      <AlertDialog
        open={Boolean(revokeApiKeyTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokeApiKeyTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Revoke API key &ldquo;{revokeApiKeyTarget?.name}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Token prefix{" "}
              <span className="font-mono text-foreground">
                {revokeApiKeyTarget?.keyPrefix}••••••••
              </span>{" "}
              owned by <span className="font-mono text-foreground">{targetUser.email}</span> will be
              revoked immediately and an audit event will be recorded.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={apiKeyBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={apiKeyBusy}
              onClick={(event) => {
                event.preventDefault();
                void handleRevokeApiKey();
              }}
            >
              {apiKeyBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              Revoke API key
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Audit Detail Drawer */}
      <Sheet
        open={Boolean(selectedLog)}
        onOpenChange={(open) => {
          if (!open) setSelectedLog(null);
        }}
      >
        <SheetContent side="right" className="overflow-y-auto">
          {selectedLog && (
            <div className="space-y-5">
              <SheetHeader>
                <div className="flex items-center gap-2">
                  <Badge variant={severityVariant(selectedLog.severity)}>
                    {selectedLog.severity.toUpperCase()}
                  </Badge>
                  <Badge variant="secondary">{selectedLog.category}</Badge>
                </div>
                <SheetTitle className="pt-1">{getAuditActionLabel(selectedLog.action)}</SheetTitle>
                <SheetDescription className="font-mono text-xs">
                  {selectedLog.action} · {selectedLog.id}
                </SheetDescription>
              </SheetHeader>

              <Separator />

              <dl className="grid grid-cols-1 gap-3 text-xs">
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Timestamp</dt>
                  <dd className="text-right font-mono text-foreground tabular-nums">
                    <div>{formatDateTime(selectedLog.createdAt)}</div>
                    <div className="text-[11px] text-muted-foreground">{selectedLog.createdAt}</div>
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Actor</dt>
                  <dd className="text-right">
                    <div className="font-medium text-foreground">{selectedLog.actorName}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {selectedLog.actorEmail}
                    </div>
                    {selectedImpersonator && (
                      <div className="mt-1 inline-flex items-center rounded border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--status-warning-fg)]">
                        via {selectedImpersonator.email}
                      </div>
                    )}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Target</dt>
                  <dd className="text-right font-mono text-foreground">
                    {selectedLog.targetLabel ?? "—"}
                    {selectedLog.targetType && (
                      <div className="text-[11px] text-muted-foreground">
                        type: {selectedLog.targetType}
                      </div>
                    )}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">IP Address</dt>
                  <dd className="font-mono text-foreground tabular-nums">
                    {selectedLog.ipAddress ?? "—"}
                  </dd>
                </div>
                <div className="space-y-1">
                  <dt className="text-muted-foreground">User Agent</dt>
                  <dd className="rounded-md border border-border bg-surface-subtle p-2 font-mono text-[11px] break-all text-muted-foreground">
                    {selectedLog.userAgent ?? "—"}
                  </dd>
                </div>
              </dl>

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground">Metadata JSON</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyMetadata(selectedLog.metadata)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy JSON
                  </Button>
                </div>
                <pre className="overflow-x-auto rounded-md border border-border bg-surface-subtle p-3 font-mono text-[11.5px] leading-relaxed text-foreground">
                  {JSON.stringify(selectedLog.metadata, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
