"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Fingerprint,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { formatDateTime } from "@/lib/utils";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export interface PasskeyListItem {
  id: string;
  name: string | null;
  deviceType: string;
  backedUp: boolean;
  createdAt: string | null;
}

interface PasskeysCardProps {
  initialPasskeys: PasskeyListItem[];
  isImpersonating?: boolean;
}

const IMPERSONATION_LOCK_REASON =
  "Disabled while impersonating another user. Stop impersonating to manage passkeys.";

const emptySubscribe = () => () => {};

function useWebAuthnSupported(): boolean {
  return React.useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined",
    () => false
  );
}

function normalizePasskeyList(
  rows: Array<{
    id: string;
    name?: string | null;
    deviceType: string;
    backedUp: boolean;
    createdAt?: Date | string | null;
  }>
): PasskeyListItem[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name ?? null,
    deviceType: row.deviceType,
    backedUp: Boolean(row.backedUp),
    createdAt:
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : typeof row.createdAt === "string"
          ? row.createdAt
          : null,
  }));
}

export function PasskeysCard({ initialPasskeys, isImpersonating = false }: PasskeysCardProps) {
  const router = useRouter();
  const webAuthnSupported = useWebAuthnSupported();

  const [passkeys, setPasskeys] = React.useState<PasskeyListItem[]>(initialPasskeys);
  const [refreshing, setRefreshing] = React.useState(false);

  const [addOpen, setAddOpen] = React.useState(false);
  const [passkeyName, setPasskeyName] = React.useState("");
  const [addBusy, setAddBusy] = React.useState(false);
  const [addError, setAddError] = React.useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = React.useState<PasskeyListItem | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);

  const refreshPasskeys = React.useCallback(async () => {
    setRefreshing(true);
    try {
      const result = await authClient.passkey.listUserPasskeys();
      if (result.error) {
        toast.error(result.error.message ?? "Failed to refresh passkeys.");
        return;
      }
      if (Array.isArray(result.data)) {
        setPasskeys(normalizePasskeyList(result.data));
      }
    } catch {
      toast.error("Network error while loading passkeys.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  async function handleAddPasskey(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAddError(null);

    if (!webAuthnSupported) {
      setAddError("This browser does not support WebAuthn passkeys.");
      return;
    }

    setAddBusy(true);
    try {
      const trimmed = passkeyName.trim();
      const result = await authClient.passkey.addPasskey({
        name: trimmed || undefined,
      });

      if (result.error) {
        setAddError(result.error.message ?? "Passkey registration was cancelled or failed.");
        setAddBusy(false);
        return;
      }

      setAddOpen(false);
      setPasskeyName("");
      toast.success("Passkey registered successfully.");
      await refreshPasskeys();
      router.refresh();
    } catch {
      setAddError("Unable to register passkey. Ensure your authenticator is ready and try again.");
    } finally {
      setAddBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      const result = await authClient.passkey.deletePasskey({ id: deleteTarget.id });
      if (result.error) {
        toast.error(result.error.message ?? "Failed to remove passkey.");
        return;
      }
      setPasskeys((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      toast.success(`Removed passkey "${deleteTarget.name ?? "Passkey"}".`);
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("Network error while removing passkey.");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CardTitle>Passkeys &amp; Security Keys</CardTitle>
              <Badge
                variant={passkeys.length > 0 ? "success" : "secondary"}
                className="tabular-nums"
              >
                {passkeys.length > 0 ? (
                  <>
                    <ShieldCheck className="h-3 w-3" />
                    {passkeys.length} registered
                  </>
                ) : (
                  "None registered"
                )}
              </Badge>
            </div>
            <CardDescription>
              Sign in passwordlessly with phishing-resistant WebAuthn credentials (Touch ID, Windows
              Hello, YubiKey, or synced password-manager passkeys).
            </CardDescription>
          </div>

          <TooltipProvider delayDuration={150}>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refreshPasskeys()}
                disabled={refreshing}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              {isImpersonating ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="inline-flex">
                      <Button type="button" size="sm" disabled>
                        <Plus className="h-3.5 w-3.5" />
                        Add passkey
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{IMPERSONATION_LOCK_REASON}</TooltipContent>
                </Tooltip>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled={!webAuthnSupported}
                  onClick={() => {
                    setPasskeyName("");
                    setAddError(null);
                    setAddOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add passkey
                </Button>
              )}
            </div>
          </TooltipProvider>
        </CardHeader>

        <CardContent className="space-y-2.5">
          {passkeys.length === 0 ? (
            <div className="rounded-md border border-border bg-surface-subtle p-3.5 text-xs text-muted-foreground">
              {webAuthnSupported
                ? "No passkeys registered yet. Add a device passkey or hardware security key for phishing-resistant sign-in."
                : "No passkeys registered. Open this page in a WebAuthn-capable browser over HTTPS or localhost to register a passkey."}
            </div>
          ) : (
            passkeys.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-md border border-border bg-surface-subtle/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
                    <Fingerprint className="h-4 w-4" />
                  </span>
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-[13px] font-medium text-foreground">
                        {item.name || "Passkey"}
                      </p>
                      <Badge variant="secondary" className="text-[11px]">
                        {item.deviceType === "multiDevice" ? "Multi-device" : "Single-device"}
                      </Badge>
                      {item.backedUp && (
                        <Badge variant="info" className="text-[11px]">
                          Synced
                        </Badge>
                      )}
                    </div>
                    <p className="font-mono text-xs text-muted-foreground tabular-nums">
                      Added {item.createdAt ? formatDateTime(item.createdAt) : "recently"}
                    </p>
                  </div>
                </div>

                {isImpersonating ? (
                  <TooltipProvider delayDuration={150}>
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
                            Delete
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{IMPERSONATION_LOCK_REASON}</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDeleteTarget(item)}
                    className="shrink-0 text-[var(--status-danger-fg)] hover:text-[var(--status-danger-fg)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Register Passkey Dialog */}
      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) {
            setPasskeyName("");
            setAddError(null);
            setAddBusy(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Register a passkey</DialogTitle>
            <DialogDescription>
              Give this authenticator a recognizable label, then follow your browser or device
              prompt to complete WebAuthn verification.
            </DialogDescription>
          </DialogHeader>

          {addError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{addError}</span>
            </div>
          )}

          <form onSubmit={handleAddPasskey} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="passkey-name">Authenticator label</Label>
              <Input
                id="passkey-name"
                placeholder="e.g., MacBook Touch ID or YubiKey 5C"
                value={passkeyName}
                onChange={(e) => setPasskeyName(e.target.value)}
                disabled={addBusy}
                maxLength={64}
                autoFocus
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddOpen(false)}
                disabled={addBusy}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={addBusy}>
                {addBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Fingerprint className="h-3.5 w-3.5" />
                )}
                {addBusy ? "Waiting for authenticator..." : "Register passkey"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Passkey AlertDialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove passkey &ldquo;{deleteTarget?.name || "Passkey"}&rdquo;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This credential will no longer be able to sign in to your account. You can re-register
              the device at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={deleteBusy}
              onClick={(event) => {
                event.preventDefault();
                void handleConfirmDelete();
              }}
            >
              {deleteBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Remove passkey
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
