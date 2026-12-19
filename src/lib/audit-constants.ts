export type AuditCategory = "auth" | "security" | "users" | "session" | "profile";
export type AuditSeverity = "info" | "warning" | "critical";

export const AUDIT_ACTIONS = [
  "auth.sign_in",
  "auth.sign_in_failed",
  "auth.sign_up",
  "auth.sign_out",
  "auth.password_reset_requested",
  "security.2fa_enabled",
  "security.2fa_verified",
  "security.2fa_failed",
  "security.2fa_disabled",
  "security.backup_codes_regenerated",
  "security.password_changed",
  "security.password_reset_completed",
  "session.revoked",
  "session.revoked_others",
  "user.created",
  "user.role_updated",
  "user.banned",
  "user.unbanned",
  "user.bulk_updated",
  "user.impersonated",
  "user.impersonation_stopped",
  "profile.updated",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ACTION_META: Record<
  string,
  { label: string; category: AuditCategory; severity: AuditSeverity }
> = {
  "auth.sign_in": { label: "Signed in", category: "auth", severity: "info" },
  "auth.sign_in_failed": {
    label: "Failed sign-in attempt",
    category: "auth",
    severity: "warning",
  },
  "auth.sign_up": { label: "Account registered", category: "auth", severity: "info" },
  "auth.sign_out": { label: "Signed out", category: "auth", severity: "info" },
  "auth.password_reset_requested": {
    label: "Password reset requested",
    category: "auth",
    severity: "warning",
  },
  "security.2fa_enabled": {
    label: "2FA enabled",
    category: "security",
    severity: "info",
  },
  "security.2fa_verified": {
    label: "2FA verified",
    category: "security",
    severity: "info",
  },
  "security.2fa_failed": {
    label: "Failed 2FA verification",
    category: "security",
    severity: "warning",
  },
  "security.2fa_disabled": {
    label: "2FA disabled",
    category: "security",
    severity: "warning",
  },
  "security.backup_codes_regenerated": {
    label: "Backup codes regenerated",
    category: "security",
    severity: "warning",
  },
  "security.password_changed": {
    label: "Password changed",
    category: "security",
    severity: "warning",
  },
  "security.password_reset_completed": {
    label: "Password reset completed",
    category: "security",
    severity: "warning",
  },
  "session.revoked": {
    label: "Session revoked",
    category: "session",
    severity: "warning",
  },
  "session.revoked_others": {
    label: "Other sessions revoked",
    category: "session",
    severity: "warning",
  },
  "user.created": { label: "User created", category: "users", severity: "info" },
  "user.role_updated": {
    label: "Role updated",
    category: "users",
    severity: "warning",
  },
  "user.banned": { label: "User banned", category: "users", severity: "critical" },
  "user.unbanned": { label: "User unbanned", category: "users", severity: "info" },
  "user.bulk_updated": {
    label: "Bulk user update",
    category: "users",
    severity: "warning",
  },
  "user.impersonated": {
    label: "Impersonation started",
    category: "users",
    severity: "critical",
  },
  "user.impersonation_stopped": {
    label: "Impersonation stopped",
    category: "users",
    severity: "warning",
  },
  "profile.updated": {
    label: "Profile updated",
    category: "profile",
    severity: "info",
  },
};

export function getAuditActionLabel(action: string): string {
  return AUDIT_ACTION_META[action]?.label ?? action;
}
