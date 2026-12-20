"use client";

import * as React from "react";
import { AlertCircle, Laptop, Loader2, LogOut, RefreshCw, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { formatDateTime, formatRelativeTime, parseUserAgent } from "@/lib/utils";
import { PasskeysCard, type PasskeyListItem } from "@/components/settings/passkeys-card";
import { TwoFactorCard } from "@/components/settings/two-factor-card";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export interface ActiveSessionItem {
  id: string;
  isCurrent: boolean;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

interface SecuritySettingsViewProps {
  twoFactorEnabled: boolean;
  isImpersonating: boolean;
  initialSessions: ActiveSessionItem[];
  initialPasskeys: PasskeyListItem[];
}

const IMPERSONATION_LOCK_REASON =
  "Disabled while impersonating another user. Stop impersonating to modify account security.";

export function SecuritySettingsView({
  twoFactorEnabled,
  isImpersonating,
  initialSessions,
  initialPasskeys,
}: SecuritySettingsViewProps) {
  // Password change state
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = React.useState(true);
  const [passwordBusy, setPasswordBusy] = React.useState(false);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);

  // Active sessions state
  const [sessions, setSessions] = React.useState<ActiveSessionItem[]>(initialSessions);
  const [sessionsLoading, setSessionsLoading] = React.useState(false);
  const [revokingId, setRevokingId] = React.useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = React.useState(false);
  const [revokeTarget, setRevokeTarget] = React.useState<ActiveSessionItem | null>(null);
  const [revokeOthersOpen, setRevokeOthersOpen] = React.useState(false);

  const otherSessionCount = sessions.filter((s) => !s.isCurrent).length;

  const refreshSessions = React.useCallback(async () => {
    setSessionsLoading(true);
    try {
      const response = await fetch("/api/security/sessions", { cache: "no-store" });
      if (!response.ok) {
        toast.error("Failed to refresh active sessions.");
        return;
      }
      const json = (await response.json()) as { sessions: ActiveSessionItem[] };
      setSessions(json.sessions);
    } catch {
      toast.error("Network error while loading sessions.");
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }

    setPasswordBusy(true);
    try {
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions,
      });

      if (result.error) {
        setPasswordError(result.error.message ?? "Unable to update password.");
        setPasswordBusy(false);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated successfully.");
      if (revokeOtherSessions) {
        await refreshSessions();
      }
    } catch {
      setPasswordError("Unable to change password right now.");
    } finally {
      setPasswordBusy(false);
    }
  }

  async function confirmRevokeSingleSession() {
    if (!revokeTarget) return;
    const sessionId = revokeTarget.id;
    setRevokingId(sessionId);
    try {
      const response = await fetch(`/api/security/sessions/${sessionId}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to revoke session.");
        return;
      }
      setSessions((prev) => prev.filter((item) => item.id !== sessionId));
      setRevokeTarget(null);
      toast.success("Session revoked immediately.");
    } catch {
      toast.error("Network error while revoking session.");
    } finally {
      setRevokingId(null);
    }
  }

  async function confirmRevokeOtherSessions() {
    setRevokingOthers(true);
    try {
      const response = await fetch("/api/security/sessions", {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string; revokedCount?: number };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to revoke other sessions.");
        return;
      }
      setSessions((prev) => prev.filter((item) => item.isCurrent));
      setRevokeOthersOpen(false);
      toast.success(`Revoked ${data.revokedCount ?? 0} other session(s).`);
    } catch {
      toast.error("Network error while revoking sessions.");
    } finally {
      setRevokingOthers(false);
    }
  }

  const revokeTargetDevice = revokeTarget ? parseUserAgent(revokeTarget.userAgent) : null;

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-5">
        <PageHeader
          title="Account Security"
          description="Manage TOTP two-factor authentication, passkeys, backup recovery codes, password credentials, and active sessions."
        />

        {isImpersonating && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning-fg)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Account security controls (2FA, passkeys, password changes, and session revocations)
              are locked while impersonating another user. Stop impersonating to restore normal
              access.
            </span>
          </div>
        )}

        {/* 2FA TOTP + Backup Codes */}
        <TwoFactorCard initialEnabled={twoFactorEnabled} isImpersonating={isImpersonating} />

        {/* Passkeys / WebAuthn */}
        <PasskeysCard initialPasskeys={initialPasskeys} isImpersonating={isImpersonating} />

        {/* Change Password */}
        <Card>
          <CardHeader>
            <CardTitle>Change Password</CardTitle>
            <CardDescription>
              Update your login credentials. Optionally sign out all other active devices at the
              same time.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {passwordError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{passwordError}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="max-w-lg space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="current-password">Current password</Label>
                <Input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  disabled={passwordBusy}
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="new-password">New password</Label>
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Min. 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    disabled={passwordBusy}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirm-new-password">Confirm new password</Label>
                  <Input
                    id="confirm-new-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={passwordBusy}
                    required
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Checkbox
                  id="revoke-others-password"
                  checked={revokeOtherSessions}
                  onCheckedChange={(checked) => setRevokeOtherSessions(checked === true)}
                />
                <Label
                  htmlFor="revoke-others-password"
                  className="text-xs font-normal text-muted-foreground"
                >
                  Revoke all other active sessions after changing password
                </Label>
              </div>

              {isImpersonating ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="inline-flex">
                      <Button type="button" size="sm" disabled>
                        Update password
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{IMPERSONATION_LOCK_REASON}</TooltipContent>
                </Tooltip>
              ) : (
                <Button type="submit" size="sm" disabled={passwordBusy}>
                  {passwordBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Update password
                </Button>
              )}
            </form>
          </CardContent>
        </Card>

        {/* Active Sessions */}
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <CardTitle>Active Sessions</CardTitle>
              <CardDescription>
                Devices currently authenticated with your account. Revoked sessions are invalidated
                immediately.
              </CardDescription>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refreshSessions()}
                disabled={sessionsLoading}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${sessionsLoading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              {isImpersonating ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="inline-flex">
                      <Button type="button" variant="destructive" size="sm" disabled>
                        <LogOut className="h-3.5 w-3.5" />
                        Revoke other sessions ({otherSessionCount})
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{IMPERSONATION_LOCK_REASON}</TooltipContent>
                </Tooltip>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={otherSessionCount === 0 || revokingOthers}
                  onClick={() => setRevokeOthersOpen(true)}
                >
                  {revokingOthers ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LogOut className="h-3.5 w-3.5" />
                  )}
                  Revoke other sessions ({otherSessionCount})
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="space-y-2.5">
            {sessions.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No active sessions found.
              </p>
            ) : (
              sessions.map((item) => {
                const device = parseUserAgent(item.userAgent);
                const isRevoking = revokingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 rounded-md border border-border bg-surface-subtle/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
                        {device.deviceType === "mobile" ? (
                          <Smartphone className="h-4 w-4" />
                        ) : (
                          <Laptop className="h-4 w-4" />
                        )}
                      </span>
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[13px] font-medium text-foreground">
                            {device.browser} on {device.os}
                          </p>
                          {item.isCurrent && <Badge variant="success">Current session</Badge>}
                        </div>
                        <p className="font-mono text-xs text-muted-foreground tabular-nums">
                          IP {item.ipAddress ?? "127.0.0.1"} · Active{" "}
                          {formatRelativeTime(item.updatedAt)} · Started{" "}
                          {formatDateTime(item.createdAt)}
                        </p>
                      </div>
                    </div>

                    {!item.isCurrent &&
                      (isImpersonating ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span tabIndex={0} className="inline-flex shrink-0">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled
                                className="text-[var(--status-danger-fg)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Revoke
                              </Button>
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>{IMPERSONATION_LOCK_REASON}</TooltipContent>
                        </Tooltip>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isRevoking || revokingOthers}
                          onClick={() => setRevokeTarget(item)}
                          className="shrink-0 text-[var(--status-danger-fg)] hover:text-[var(--status-danger-fg)]"
                        >
                          {isRevoking ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          Revoke
                        </Button>
                      ))}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Single Session Revoke AlertDialog */}
        <AlertDialog
          open={Boolean(revokeTarget)}
          onOpenChange={(open) => {
            if (!open) setRevokeTarget(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Revoke this session?</AlertDialogTitle>
              <AlertDialogDescription>
                {revokeTargetDevice
                  ? `${revokeTargetDevice.browser} on ${revokeTargetDevice.os}`
                  : "This device"}{" "}
                (<span className="font-mono">{revokeTarget?.ipAddress ?? "127.0.0.1"}</span>) will
                be signed out immediately and must re-authenticate to regain access.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={Boolean(revokingId)}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={Boolean(revokingId)}
                onClick={(event) => {
                  event.preventDefault();
                  void confirmRevokeSingleSession();
                }}
              >
                {revokingId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Revoke session
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Revoke All Other Sessions AlertDialog */}
        <AlertDialog open={revokeOthersOpen} onOpenChange={setRevokeOthersOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Revoke all other sessions?</AlertDialogTitle>
              <AlertDialogDescription>
                This will immediately sign out{" "}
                <span className="font-mono font-medium text-foreground">{otherSessionCount}</span>{" "}
                other active session{otherSessionCount === 1 ? "" : "s"} across all devices. Your
                current session will remain active.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={revokingOthers}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={revokingOthers}
                onClick={(event) => {
                  event.preventDefault();
                  void confirmRevokeOtherSessions();
                }}
              >
                {revokingOthers && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Revoke {otherSessionCount} session{otherSessionCount === 1 ? "" : "s"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}
