export type AuditCategory = "auth" | "security" | "users" | "session" | "profile" | "projects";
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
  "auth.email_verification_sent",
  "auth.email_verified",
  "user.invited",
  "user.sessions_revoked_by_admin",
  "user.password_reset_forced",
  "user.two_factor_removed",
  "project.created",
  "project.updated",
  "project.deleted",
  "auth.passkey_sign_in",
  "security.passkey_added",
  "security.passkey_removed",
  "api_key.created",
  "api_key.revoked",
  "api_key.revoked_by_admin",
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
  "auth.email_verification_sent": {
    label: "Verification email sent",
    category: "auth",
    severity: "info",
  },
  "auth.email_verified": { label: "Email verified", category: "auth", severity: "info" },
  "user.invited": { label: "User invited", category: "users", severity: "info" },
  "user.sessions_revoked_by_admin": {
    label: "Sessions revoked by admin",
    category: "users",
    severity: "warning",
  },
  "user.password_reset_forced": {
    label: "Password reset forced",
    category: "users",
    severity: "critical",
  },
  "user.two_factor_removed": {
    label: "2FA removed by admin",
    category: "users",
    severity: "critical",
  },
  "project.created": { label: "Project created", category: "projects", severity: "info" },
  "project.updated": { label: "Project updated", category: "projects", severity: "info" },
  "project.deleted": { label: "Project deleted", category: "projects", severity: "warning" },
  "auth.passkey_sign_in": {
    label: "Signed in with passkey",
    category: "auth",
    severity: "info",
  },
  "security.passkey_added": {
    label: "Passkey registered",
    category: "security",
    severity: "info",
  },
  "security.passkey_removed": {
    label: "Passkey removed",
    category: "security",
    severity: "warning",
  },
  "api_key.created": {
    label: "API key created",
    category: "security",
    severity: "info",
  },
  "api_key.revoked": {
    label: "API key revoked",
    category: "security",
    severity: "warning",
  },
  "api_key.revoked_by_admin": {
    label: "API key revoked by admin",
    category: "users",
    severity: "warning",
  },
};

export function getAuditActionLabel(action: string): string {
  return AUDIT_ACTION_META[action]?.label ?? action;
}
