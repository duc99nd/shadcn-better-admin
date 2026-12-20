import type { LucideIcon } from "lucide-react";
import {
  FileClock,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  description: string;
  exact?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      {
        title: "Overview",
        href: "/dashboard",
        icon: LayoutDashboard,
        description: "KPIs, activity trends, and recent security events",
        exact: true,
      },
      {
        title: "Projects",
        href: "/dashboard/projects",
        icon: FolderKanban,
        description: "Track projects by status and owner with role-based editing",
      },
    ],
  },
  {
    label: "Access & Governance",
    items: [
      {
        title: "Users & RBAC",
        href: "/dashboard/users",
        icon: Users,
        description: "Directory, role assignments, bans, and bulk actions",
      },
      {
        title: "Audit Logs",
        href: "/dashboard/audit-logs",
        icon: FileClock,
        description: "Tamper-evident security trail with JSON inspection",
      },
    ],
  },
  {
    label: "Account",
    items: [
      {
        title: "Security & 2FA",
        href: "/dashboard/settings/security",
        icon: ShieldCheck,
        description: "TOTP authenticator, passkeys, backup codes, password, and sessions",
      },
      {
        title: "API Keys",
        href: "/dashboard/settings/api-keys",
        icon: KeyRound,
        description: "Scoped Bearer tokens for scripts, webhooks, and CI automation",
      },
      {
        title: "Profile & Preferences",
        href: "/dashboard/settings/profile",
        icon: SlidersHorizontal,
        description: "Account identity, theme, and display density",
      },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

const ROUTE_BREADCRUMBS: Record<string, BreadcrumbItem[]> = {
  "/dashboard": [{ label: "Dashboard", href: "/dashboard" }, { label: "Overview" }],
  "/dashboard/users": [{ label: "Dashboard", href: "/dashboard" }, { label: "Users & RBAC" }],
  "/dashboard/projects": [{ label: "Dashboard", href: "/dashboard" }, { label: "Projects" }],
  "/dashboard/audit-logs": [{ label: "Dashboard", href: "/dashboard" }, { label: "Audit Logs" }],
  "/dashboard/settings/security": [
    { label: "Dashboard", href: "/dashboard" },
    { label: "Settings" },
    { label: "Security & 2FA" },
  ],
  "/dashboard/settings/api-keys": [
    { label: "Dashboard", href: "/dashboard" },
    { label: "Settings" },
    { label: "API Keys" },
  ],
  "/dashboard/settings/profile": [
    { label: "Dashboard", href: "/dashboard" },
    { label: "Settings" },
    { label: "Profile & Preferences" },
  ],
};

export function getBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const exact = ROUTE_BREADCRUMBS[pathname];
  if (exact) {
    return exact;
  }

  if (pathname.startsWith("/dashboard/users/")) {
    return [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Users & RBAC", href: "/dashboard/users" },
      { label: "User Details" },
    ];
  }

  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) {
    return [{ label: "Dashboard", href: "/dashboard" }];
  }

  return segments.map((segment, index) => {
    const href = `/${segments.slice(0, index + 1).join("/")}`;
    const label = segment
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    return index < segments.length - 1 ? { label, href } : { label };
  });
}

export function isNavItemActive(pathname: string, item: NavItem): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
