"use client";

import * as React from "react";
import { AlertTriangle, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { APP_ROLES, ROLE_META, type AppRole } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

export interface UserRow {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: AppRole;
  banned: boolean;
  banReason: string | null;
  twoFactorEnabled: boolean;
  emailVerified: boolean;
  createdAt: string;
}

function generateStrongPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = new Uint8Array(14);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

interface CreateUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function CreateUserDialog({ open, onOpenChange, onSuccess }: CreateUserDialogProps) {
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState<AppRole>("viewer");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setName("");
      setEmail("");
      setPassword("");
      setRole("viewer");
      setError(null);
    }
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role }),
      });
      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        setError(data.error ?? "Failed to create user.");
        setSubmitting(false);
        return;
      }

      toast.success(`Created account for ${email}.`);
      onOpenChange(false);
      onSuccess();
    } catch {
      setError("Network error while creating user.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create user</DialogTitle>
          <DialogDescription>
            Provision a new account with credential login and an initial RBAC role.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="create-user-name">Full name</Label>
            <Input
              id="create-user-name"
              placeholder="Samira Haddad"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="create-user-email">Email address</Label>
            <Input
              id="create-user-email"
              type="email"
              placeholder="samira@acme.dev"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="create-user-password">Temporary password</Label>
              <button
                type="button"
                onClick={() => setPassword(generateStrongPassword())}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <KeyRound className="h-3 w-3" />
                Generate
              </button>
            </div>
            <Input
              id="create-user-password"
              type="text"
              placeholder="Minimum 8 characters"
              className="font-mono text-xs"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="create-user-role">Role</Label>
            <Select value={role} onValueChange={(val) => setRole(val as AppRole)}>
              <SelectTrigger id="create-user-role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {APP_ROLES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_META[r].label} — {ROLE_META[r].description}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Create account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ChangeRoleDialogProps {
  user: UserRow | null;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function ChangeRoleDialog({ user, onOpenChange, onSuccess }: ChangeRoleDialogProps) {
  const [selectedRole, setSelectedRole] = React.useState<AppRole>(user?.role ?? "viewer");
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSave() {
    if (!user) return;
    setSubmitting(true);
    try {
      const response = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_role", role: selectedRole }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to update role.");
        return;
      }
      toast.success(`Updated ${user.name}'s role to ${ROLE_META[selectedRole].label}.`);
      onOpenChange(false);
      onSuccess();
    } catch {
      toast.error("Network error while updating role.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(user)} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change role</DialogTitle>
          <DialogDescription>
            Assign RBAC permissions for{" "}
            <span className="font-medium text-foreground">{user?.name}</span>{" "}
            <span className="font-mono text-xs">({user?.email})</span>. Changes take effect
            immediately.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-1">
          {APP_ROLES.map((roleKey) => {
            const meta = ROLE_META[roleKey];
            const active = selectedRole === roleKey;
            return (
              <button
                key={roleKey}
                type="button"
                onClick={() => setSelectedRole(roleKey)}
                className={cn(
                  "flex w-full items-start justify-between gap-3 rounded-md border p-3 text-left transition-colors",
                  active
                    ? "border-signal bg-surface-subtle ring-1 ring-signal"
                    : "border-border hover:bg-accent/40"
                )}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-foreground">{meta.label}</span>
                    {user?.role === roleKey && <Badge variant="secondary">Current</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{meta.description}</p>
                </div>
                <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
              </button>
            );
          })}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={submitting || selectedRole === user?.role}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Save role
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface BanUserDialogProps {
  user: UserRow | null;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

export function BanUserDialog({ user, onOpenChange, onSuccess }: BanUserDialogProps) {
  const [reason, setReason] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setReason("");
    }
    onOpenChange(nextOpen);
  }

  const isUnban = Boolean(user?.banned);

  async function handleConfirm() {
    if (!user) return;
    setSubmitting(true);
    try {
      const response = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isUnban ? { action: "unban" } : { action: "ban", banReason: reason }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Failed to update account status.");
        return;
      }

      toast.success(
        isUnban
          ? `Restored access for ${user.name}.`
          : `Suspended ${user.name} and revoked all active sessions.`
      );
      onOpenChange(false);
      onSuccess();
    } catch {
      toast.error("Network error while updating account status.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={Boolean(user)} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isUnban ? "Restore user access" : "Suspend user account"}</DialogTitle>
          <DialogDescription>
            {isUnban ? (
              <>
                Re-enable sign-in access for{" "}
                <span className="font-medium text-foreground">{user?.name}</span> (
                <span className="font-mono text-xs">{user?.email}</span>).
              </>
            ) : (
              <>
                Immediately block <span className="font-medium text-foreground">{user?.name}</span>{" "}
                (<span className="font-mono text-xs">{user?.email}</span>) and terminate all active
                sessions.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {!isUnban && (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger-fg)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                All active database sessions for this user will be revoked immediately and recorded
                as a critical audit event.
              </span>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ban-reason">Reason (recorded in audit log)</Label>
              <Input
                id="ban-reason"
                placeholder="e.g., Compromised credentials or offboarding policy"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={isUnban ? "default" : "destructive"}
            onClick={handleConfirm}
            disabled={submitting}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isUnban ? "Restore access" : "Suspend & revoke sessions"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
