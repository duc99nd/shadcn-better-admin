import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

export const APP_ROLES = ["admin", "editor", "viewer"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const statement = {
  ...defaultStatements,
  auditLog: ["list", "inspect"],
  dashboard: ["view", "manage"],
  project: ["create", "read", "update", "delete"],
} as const;

export const ac = createAccessControl(statement);

export const adminRole = ac.newRole({
  ...adminAc.statements,
  auditLog: ["list", "inspect"],
  dashboard: ["view", "manage"],
  project: ["create", "read", "update", "delete"],
});

export const editorRole = ac.newRole({
  user: ["list", "get", "update"],
  session: ["list"],
  auditLog: ["list", "inspect"],
  dashboard: ["view", "manage"],
  project: ["create", "read", "update"],
});

export const viewerRole = ac.newRole({
  user: ["list", "get"],
  session: [],
  auditLog: ["list"],
  dashboard: ["view"],
  project: ["read"],
});

export const roles = {
  admin: adminRole,
  editor: editorRole,
  viewer: viewerRole,
};

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === "string" && (APP_ROLES as readonly string[]).includes(value);
}

export function normalizeRole(value: string | null | undefined): AppRole {
  if (isAppRole(value)) {
    return value;
  }
  return "viewer";
}

export function isAdminRole(role: string | null | undefined): boolean {
  return normalizeRole(role) === "admin";
}

export function canManageUsers(role: string | null | undefined): boolean {
  return normalizeRole(role) === "admin";
}

export function canInspectAuditLogs(role: string | null | undefined): boolean {
  const normalized = normalizeRole(role);
  return normalized === "admin" || normalized === "editor";
}

/** Admin and editor can create projects; viewers are read-only. */
export function canCreateProjects(role: string | null | undefined): boolean {
  const normalized = normalizeRole(role);
  return normalized === "admin" || normalized === "editor";
}

/** Admin and editor can edit projects; viewers are read-only. */
export function canEditProjects(role: string | null | undefined): boolean {
  const normalized = normalizeRole(role);
  return normalized === "admin" || normalized === "editor";
}

/** Deleting is irreversible, so it is admin-only. */
export function canDeleteProjects(role: string | null | undefined): boolean {
  return normalizeRole(role) === "admin";
}

export const ROLE_META: Record<
  AppRole,
  {
    label: string;
    description: string;
    badgeVariant: "info" | "warning" | "secondary";
  }
> = {
  admin: {
    label: "Admin",
    description: "Full access to users, roles, bans, sessions, and audit logs.",
    badgeVariant: "info",
  },
  editor: {
    label: "Editor",
    description: "Can inspect operational data and audit events without changing access controls.",
    badgeVariant: "warning",
  },
  viewer: {
    label: "Viewer",
    description: "Read-only dashboard access and self-service security settings.",
    badgeVariant: "secondary",
  },
};
