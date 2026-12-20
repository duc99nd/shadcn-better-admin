import { describe, expect, it } from "vitest";
import { getAuditActionLabel } from "@/lib/audit-constants";
import { getBreadcrumbs, isNavItemActive, ALL_NAV_ITEMS } from "@/lib/navigation";
import {
  canInspectAuditLogs,
  canManageUsers,
  isAdminRole,
  isAppRole,
  normalizeRole,
} from "@/lib/permissions";
import { getSafeCallbackUrl } from "@/lib/redirect";
import { getInitials, parseUserAgent } from "@/lib/utils";

describe("RBAC permissions", () => {
  it("recognizes valid roles and falls back to viewer", () => {
    expect(isAppRole("admin")).toBe(true);
    expect(isAppRole("editor")).toBe(true);
    expect(isAppRole("viewer")).toBe(true);
    expect(isAppRole("superadmin")).toBe(false);
    expect(normalizeRole("unknown")).toBe("viewer");
    expect(normalizeRole(null)).toBe("viewer");
  });

  it("enforces admin-only user management and admin/editor audit inspection", () => {
    expect(isAdminRole("admin")).toBe(true);
    expect(canManageUsers("admin")).toBe(true);
    expect(canManageUsers("editor")).toBe(false);
    expect(canManageUsers("viewer")).toBe(false);

    expect(canInspectAuditLogs("admin")).toBe(true);
    expect(canInspectAuditLogs("editor")).toBe(true);
    expect(canInspectAuditLogs("viewer")).toBe(false);
  });
});

describe("Navigation & breadcrumbs", () => {
  it("resolves dynamic breadcrumbs for core dashboard routes", () => {
    expect(getBreadcrumbs("/dashboard")).toEqual([
      { label: "Dashboard", href: "/dashboard" },
      { label: "Overview" },
    ]);
    expect(getBreadcrumbs("/dashboard/settings/security")).toEqual([
      { label: "Dashboard", href: "/dashboard" },
      { label: "Settings" },
      { label: "Security & 2FA" },
    ]);
    expect(getBreadcrumbs("/dashboard/settings/api-keys")).toEqual([
      { label: "Dashboard", href: "/dashboard" },
      { label: "Settings" },
      { label: "API Keys" },
    ]);
  });

  it("matches exact overview route without highlighting on nested routes", () => {
    const overview = ALL_NAV_ITEMS.find((item) => item.href === "/dashboard")!;
    const users = ALL_NAV_ITEMS.find((item) => item.href === "/dashboard/users")!;

    expect(isNavItemActive("/dashboard", overview)).toBe(true);
    expect(isNavItemActive("/dashboard/users", overview)).toBe(false);
    expect(isNavItemActive("/dashboard/users", users)).toBe(true);
  });
});

describe("Utility helpers", () => {
  it("derives readable initials from name or email", () => {
    expect(getInitials("Alex Rivera")).toBe("AR");
    expect(getInitials("Maya")).toBe("MA");
    expect(getInitials("", "admin@acme.dev")).toBe("AA");
  });

  it("parses desktop and mobile user agents", () => {
    expect(
      parseUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
      )
    ).toEqual({ browser: "Chrome", os: "macOS", deviceType: "desktop" });

    expect(
      parseUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Safari/604.1"
      )
    ).toEqual({ browser: "Safari", os: "iOS", deviceType: "mobile" });
  });
});

describe("Safe callback URL sanitization", () => {
  it("allows internal relative paths with query strings", () => {
    expect(getSafeCallbackUrl("/dashboard/users?role=admin&page=2")).toBe(
      "/dashboard/users?role=admin&page=2"
    );
    expect(getSafeCallbackUrl("/dashboard/settings/security#sessions")).toBe(
      "/dashboard/settings/security#sessions"
    );
  });

  it("blocks protocol-relative, backslash, and external redirect attempts", () => {
    expect(getSafeCallbackUrl("//evil.example/phish")).toBe("/dashboard");
    expect(getSafeCallbackUrl("/\\evil.example")).toBe("/dashboard");
    expect(getSafeCallbackUrl("/dashboard\\evil")).toBe("/dashboard");
    expect(getSafeCallbackUrl("https://evil.example/dashboard")).toBe("/dashboard");
    expect(getSafeCallbackUrl("javascript:alert(1)")).toBe("/dashboard");
    expect(getSafeCallbackUrl("/dashboard\nSet-Cookie:a=b")).toBe("/dashboard");
    expect(getSafeCallbackUrl(undefined)).toBe("/dashboard");
  });
});

describe("Audit action metadata", () => {
  it("resolves human-readable labels including impersonation, passkey, and API key events", () => {
    expect(getAuditActionLabel("user.impersonated")).toBe("Impersonation started");
    expect(getAuditActionLabel("user.impersonation_stopped")).toBe("Impersonation stopped");
    expect(getAuditActionLabel("security.2fa_failed")).toBe("Failed 2FA verification");
    expect(getAuditActionLabel("auth.passkey_sign_in")).toBe("Signed in with passkey");
    expect(getAuditActionLabel("security.passkey_added")).toBe("Passkey registered");
    expect(getAuditActionLabel("security.passkey_removed")).toBe("Passkey removed");
    expect(getAuditActionLabel("api_key.created")).toBe("API key created");
    expect(getAuditActionLabel("api_key.revoked")).toBe("API key revoked");
    expect(getAuditActionLabel("api_key.revoked_by_admin")).toBe("API key revoked by admin");
    expect(getAuditActionLabel("custom.event")).toBe("custom.event");
  });
});
