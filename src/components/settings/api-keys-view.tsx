"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  API_KEY_EXPIRY_LABELS,
  API_KEY_EXPIRY_OPTIONS,
  API_KEY_SCOPES,
  API_KEY_SCOPE_META,
  getApiKeyStatus,
  type ApiKeyExpiryOption,
  type ApiKeyItem,
  type ApiKeyScope,
} from "@/lib/api-key-constants";
import type { AppRole } from "@/lib/permissions";
import { formatDateTime, formatRelativeTime } from "@/lib/utils";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface ApiKeysViewProps {
  initialKeys: ApiKeyItem[];
  userRole: AppRole;
  isImpersonating: boolean;
}

const IMPERSONATION_LOCK_REASON =
  "Disabled while impersonating another user. Stop impersonating to create or revoke API keys.";

export function ApiKeysView({ initialKeys, userRole, isImpersonating }: ApiKeysViewProps) {
  const [keys, setKeys] = React.useState<ApiKeyItem[]>(initialKeys);
  const [refreshing, setRefreshing] = React.useState(false);

  // Create dialog state
  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [selectedScopes, setSelectedScopes] = React.useState<ApiKeyScope[]>(["projects:read"]);
  const [expiresIn, setExpiresIn] = React.useState<ApiKeyExpiryOption>("90d");
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [revealedKey, setRevealedKey] = React.useState<{
    rawKey: string;
    name: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = React.useState(false);

  // Revoke dialog state
  const [revokeTarget, setRevokeTarget] = React.useState<ApiKeyItem | null>(null);
  const [revoking, setRevoking] = React.useState(false);

  const activeCount = React.useMemo(
    () => keys.filter((k) => getApiKeyStatus(k) === "active").length,
    [keys]
  );

  const refreshKeys = React.useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/api/security/api-keys", { cache: "no-store" });
      if (!response.ok) {
        toast.error("Failed to refresh API keys.");
        return;
      }
      const data = (await response.json()) as { apiKeys: ApiKeyItem[] };
      setKeys(data.apiKeys);
    } catch {
      toast.error("Network error while loading API keys.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  function resetCreateDialog() {
    setName("");
    setSelectedScopes(["projects:read"]);
    setExpiresIn("90d");
    setCreateError(null);
    setCreating(false);
    setRevealedKey(null);
    setCopiedKey(false);
  }

  function toggleScope(scope: ApiKeyScope, checked: boolean) {
    setSelectedScopes((prev) => {
      if (checked) {
        return prev.includes(scope) ? prev : [...prev, scope];
      }
      return prev.filter((item) => item !== scope);
    });
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setCreateError("Key name must be at least 2 characters.");
      return;
    }
    if (selectedScopes.length === 0) {
      setCreateError("Select at least one permission scope.");
      return;
    }

    setCreating(true);
    try {
      const response = await fetch("/api/security/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          scopes: selectedScopes,
          expiresIn,
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        apiKey?: ApiKeyItem;
        rawKey?: string;
      };
      if (!response.ok || !data.apiKey || !data.rawKey) {
        setCreateError(data.error ?? "Unable to create API key.");
        setCreating(false);
        return;
      }

      setKeys((prev) => [data.apiKey!, ...prev]);
      setRevealedKey({ rawKey: data.rawKey, name: data.apiKey.name });
      toast.success(`API key "${data.apiKey.name}" created. Copy it now.`);
    } catch {
      setCreateError("Network error while creating API key.");
    } finally {
      setCreating(false);
    }
  }

  async function handleCopyRawKey() {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey.rawKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 1800);
      toast.success("Copied API key to clipboard.");
    } catch {
      toast.error("Unable to copy to clipboard.");
    }
  }

  async function handleConfirmRevoke() {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      const response = await fetch(`/api/security/api-keys/${revokeTarget.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string; revokedAt?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to revoke API key.");
        return;
      }
      const revokedAt = data.revokedAt ?? new Date().toISOString();
      setKeys((prev) =>
        prev.map((item) => (item.id === revokeTarget.id ? { ...item, revokedAt } : item))
      );
      toast.success(`Revoked API key "${revokeTarget.name}".`);
      setRevokeTarget(null);
    } catch {
      toast.error("Network error while revoking API key.");
    } finally {
      setRevoking(false);
    }
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-5">
        <PageHeader
          title="API Keys"
          description="Create SHA-256 hashed Bearer tokens for scripts, integrations, and CI automation. Keys inherit your RBAC role ceiling."
          actions={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refreshKeys()}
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
                        Create API key
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{IMPERSONATION_LOCK_REASON}</TooltipContent>
                </Tooltip>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    resetCreateDialog();
                    setCreateOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create API key
                </Button>
              )}
            </>
          }
        />

        {isImpersonating && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning-fg)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              API key creation and revocation are locked while impersonating another user. Stop
              impersonating to manage your own tokens.
            </span>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Personal Access Tokens
              <Badge variant="secondary" className="font-mono tabular-nums">
                {activeCount} active
              </Badge>
            </CardTitle>
            <CardDescription>
              Only the prefix and SHA-256 digest are stored in the database. Raw secrets are shown
              once at creation and cannot be recovered.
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
                  <TableHead className="hidden lg:table-cell">Expires</TableHead>
                  <TableHead className="pr-4 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {keys.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="h-28 text-center text-xs text-muted-foreground"
                    >
                      No API keys yet. Create a scoped token to authenticate automated requests via{" "}
                      <code className="font-mono text-foreground">Authorization: Bearer</code>.
                    </TableCell>
                  </TableRow>
                ) : (
                  keys.map((item) => {
                    const status = getApiKeyStatus(item);
                    const canRevoke = status !== "revoked";
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="pl-4">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface-subtle text-muted-foreground">
                              <KeyRound className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">{item.name}</p>
                              <p className="font-mono text-[11.5px] text-muted-foreground">
                                {item.keyPrefix}••••••••
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {item.scopes.map((scope) => (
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
                          {item.lastUsedAt ? formatRelativeTime(item.lastUsedAt) : "Never"}
                        </TableCell>
                        <TableCell className="hidden font-mono text-xs text-muted-foreground tabular-nums lg:table-cell">
                          {item.expiresAt ? formatDateTime(item.expiresAt) : "Never"}
                        </TableCell>
                        <TableCell className="pr-4 text-right">
                          {!canRevoke ? (
                            <span className="font-mono text-[11px] text-muted-foreground">
                              Revoked
                            </span>
                          ) : isImpersonating ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span tabIndex={0} className="inline-flex">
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
                              onClick={() => setRevokeTarget(item)}
                              className="text-[var(--status-danger-fg)] hover:text-[var(--status-danger-fg)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Revoke
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Authentication Example</CardTitle>
            <CardDescription>
              Pass your token in the <code className="font-mono">Authorization</code> header. Every
              write call is audited with the key prefix and bound to your{" "}
              <span className="font-medium text-foreground">{userRole}</span> RBAC role.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="overflow-x-auto rounded-md border border-border bg-surface-subtle p-3 font-mono text-xs leading-relaxed text-foreground">
              {`curl -sS -H "Authorization: Bearer sba_your_token_here" \\
  http://localhost:3000/api/projects`}
            </pre>
          </CardContent>
        </Card>

        {/* Create API Key Dialog */}
        <Dialog
          open={createOpen}
          onOpenChange={(open) => {
            setCreateOpen(open);
            if (!open) resetCreateDialog();
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{revealedKey ? "Save your new API key" : "Create API key"}</DialogTitle>
              <DialogDescription>
                {revealedKey
                  ? "Copy this secret token now. Once you close this dialog, it cannot be retrieved again."
                  : "Generate a scoped Bearer token hashed with SHA-256 before storage."}
              </DialogDescription>
            </DialogHeader>

            {revealedKey ? (
              <div className="space-y-4">
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2.5 text-xs text-[var(--status-warning-fg)]"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Store this token in a secret manager or CI vault. Anyone with this key can act
                    within its granted scopes until revoked.
                  </span>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="revealed-api-key">API Key ({revealedKey.name})</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="revealed-api-key"
                      readOnly
                      value={revealedKey.rawKey}
                      className="font-mono text-xs"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleCopyRawKey()}
                    >
                      {copiedKey ? (
                        <Check className="h-3.5 w-3.5 text-[var(--status-success-fg)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedKey ? "Copied" : "Copy"}
                    </Button>
                  </div>
                </div>

                <DialogFooter>
                  <Button type="button" onClick={() => setCreateOpen(false)}>
                    Done
                  </Button>
                </DialogFooter>
              </div>
            ) : (
              <form onSubmit={handleCreate} className="space-y-4">
                {createError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{createError}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="api-key-name">Key name</Label>
                  <Input
                    id="api-key-name"
                    placeholder="e.g., GitHub Actions CI"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={creating}
                    autoFocus
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Scopes</Label>
                  <div className="space-y-2 rounded-md border border-border bg-surface-subtle p-3">
                    {API_KEY_SCOPES.map((scope) => {
                      const meta = API_KEY_SCOPE_META[scope];
                      const checked = selectedScopes.includes(scope);
                      return (
                        <label
                          key={scope}
                          htmlFor={`scope-${scope}`}
                          className="flex cursor-pointer items-start gap-2.5"
                        >
                          <Checkbox
                            id={`scope-${scope}`}
                            checked={checked}
                            onCheckedChange={(val) => toggleScope(scope, val === true)}
                            disabled={creating}
                            className="mt-0.5"
                          />
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-foreground">
                                {meta.label}
                              </span>
                              <code className="font-mono text-[11px] text-muted-foreground">
                                {scope}
                              </code>
                            </div>
                            <p className="text-[11.5px] text-muted-foreground">
                              {meta.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  {userRole === "viewer" && selectedScopes.includes("projects:write") && (
                    <p className="text-[11.5px] text-muted-foreground">
                      Note: Your account has the <span className="font-medium">viewer</span> role,
                      so write requests remain blocked unless an administrator promotes your role.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="api-key-expiry">Expiration</Label>
                  <Select
                    value={expiresIn}
                    onValueChange={(val) => setExpiresIn(val as ApiKeyExpiryOption)}
                    disabled={creating}
                  >
                    <SelectTrigger id="api-key-expiry">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {API_KEY_EXPIRY_OPTIONS.map((option) => (
                        <SelectItem key={option} value={option}>
                          {API_KEY_EXPIRY_LABELS[option]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCreateOpen(false)}
                    disabled={creating}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={creating}>
                    {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Create key
                  </Button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        </Dialog>

        {/* Revoke API Key AlertDialog */}
        <AlertDialog
          open={Boolean(revokeTarget)}
          onOpenChange={(open) => {
            if (!open) setRevokeTarget(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                Revoke API key &ldquo;{revokeTarget?.name}&rdquo;?
              </AlertDialogTitle>
              <AlertDialogDescription>
                Token prefix{" "}
                <span className="font-mono text-foreground">{revokeTarget?.keyPrefix}••••••••</span>{" "}
                will be permanently invalidated immediately. Any script or integration using this
                key will receive HTTP 401.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={revoking}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={revoking}
                onClick={(event) => {
                  event.preventDefault();
                  void handleConfirmRevoke();
                }}
              >
                {revoking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Revoke API key
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}
