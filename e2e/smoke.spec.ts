import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const ORIGIN = "http://localhost:3100";
const EMAIL_CAPTURE_PATH = path.resolve(
  process.cwd(),
  process.env.EMAIL_CAPTURE_FILE ?? "data/e2e-emails.jsonl"
);

interface CapturedEmailRecord {
  to: string;
  subject: string;
  tag: string;
  actionUrl: string | null;
}

function readCapturedEmails(): CapturedEmailRecord[] {
  if (!fs.existsSync(EMAIL_CAPTURE_PATH)) {
    return [];
  }
  const raw = fs.readFileSync(EMAIL_CAPTURE_PATH, "utf8").trim();
  if (!raw) return [];
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as CapturedEmailRecord);
}

test.describe("shadcn-better-admin smoke & security E2E", () => {
  test("redirects unauthenticated visitors from /dashboard to /sign-in and serves strict CSP + security headers", async ({
    page,
  }) => {
    const response = await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in/);
    await expect(page.getByText("Sign in to your console")).toBeVisible();

    const headers = response?.headers() ?? {};
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toMatch(/'nonce-[^']+'/);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    // Production server (next start) emits HSTS
    expect(headers["strict-transport-security"]).toContain("max-age=");

    // Readiness healthcheck endpoint responds 200 with no-store and active DB dialect
    const healthRes = await page.request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    expect(healthRes.headers()["cache-control"]).toContain("no-store");
    const healthJson = (await healthRes.json()) as {
      status: string;
      database: string;
      dialect: string;
    };
    expect(healthJson.status).toBe("ok");
    expect(healthJson.database).toBe("ok");
    expect(["sqlite", "pg"]).toContain(healthJson.dialect);
  });

  test("exercises full Demo Admin console workflow, invites, user detail recovery, Projects CRUD + RBAC, impersonation isolation, and last-admin protection with 0 console errors", async ({
    page,
    browser,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    // 1. Demo Admin Login
    await page.goto("/sign-in");
    await expect(page.getByText("Demo Admin Workspace")).toBeVisible();
    await page.getByRole("button", { name: "Demo login" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    // 2. Overview: 4 KPIs, charts, and recent events
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(page.getByText("Total Users", { exact: true })).toBeVisible();
    await expect(page.getByText("2FA Adoption", { exact: true })).toBeVisible();
    await expect(page.getByText("Active Sessions", { exact: true })).toBeVisible();
    await expect(page.getByText("Audit Events (7d)", { exact: true })).toBeVisible();
    await expect(page.getByText("Authentication & Security Activity")).toBeVisible();
    await expect(page.getByText("Recent Security & Audit Events")).toBeVisible();

    const sidebarNav = page.getByRole("navigation", { name: "Primary sidebar navigation" });

    // 3. Projects CRUD (reference module)
    await sidebarNav.getByRole("link", { name: "Projects", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/projects/);
    await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
    await expect(page.getByText("Atlas Billing Migration")).toBeVisible();

    // Filter by status and verify URL persistence across reload (nuqs)
    await page.getByRole("combobox", { name: "Filter by status" }).click();
    await page.getByRole("option", { name: "Paused" }).click();
    await expect(page).toHaveURL(/status=paused/);
    await page.reload();
    await expect(page).toHaveURL(/status=paused/);
    await expect(page.getByText("Legacy CRM Sunset")).toBeVisible();
    await page.getByRole("button", { name: "Reset" }).click();

    // Verify SQL LIKE/ILIKE wildcard `%` is escaped cleanly on both SQLite and Postgres
    const projectSearch = page.getByRole("textbox", {
      name: "Search projects by name or description",
    });
    await projectSearch.fill("%");
    await expect(page.getByText("No projects match the current filters.")).toBeVisible();
    await page.getByRole("button", { name: "Reset" }).click();

    // Create a project
    await page.getByRole("button", { name: "New project" }).click();
    await page.getByLabel("Project name").fill("E2E Governance Pipeline");
    await page
      .getByLabel("Description", { exact: true })
      .fill("Automated release governance checks");
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByText("E2E Governance Pipeline", { exact: true })).toBeVisible();

    // Edit the created project
    await page.getByRole("button", { name: "Actions for E2E Governance Pipeline" }).click();
    await page.getByRole("menuitem", { name: "Edit project" }).click();
    await page.getByLabel("Project name").fill("E2E Governance Pipeline v2");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("E2E Governance Pipeline v2", { exact: true })).toBeVisible();

    // Verify Projects CSV export
    const projectsCsvRes = await page.request.get("/api/projects/export");
    expect(projectsCsvRes.status()).toBe(200);
    expect(projectsCsvRes.headers()["content-type"]).toContain("text/csv");
    const projectsCsvText = await projectsCsvRes.text();
    expect(projectsCsvText).toContain("ID,Name,Description,Status,Owner");
    expect(projectsCsvText).toContain("E2E Governance Pipeline v2");

    // Delete the created project via AlertDialog
    await page.getByRole("button", { name: "Actions for E2E Governance Pipeline v2" }).click();
    await page.getByRole("menuitem", { name: "Delete project" }).click();
    await expect(page.getByText(/Delete project .*E2E Governance Pipeline v2/)).toBeVisible();
    await page.getByRole("button", { name: "Delete project" }).click();
    await expect(page.getByText("E2E Governance Pipeline v2", { exact: true })).toHaveCount(0);

    // 4. Users & RBAC: search, URL filter persistence, wildcard escaping, invite flow, role, ban, CSV
    await sidebarNav.getByRole("link", { name: "Users & RBAC", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/users/);
    await expect(page.getByRole("heading", { name: "Users & RBAC" })).toBeVisible();
    await expect(page.getByText("Elena Popescu")).toBeVisible();

    // Filter by role and verify URL persistence across reload (nuqs)
    await page.getByRole("combobox", { name: "Filter by role" }).click();
    await page.getByRole("option", { name: "Editor" }).click();
    await expect(page).toHaveURL(/role=editor/);
    await page.reload();
    await expect(page).toHaveURL(/role=editor/);
    await expect(page.getByText("Daniel Kim")).toBeVisible();

    await page.getByRole("button", { name: "Reset" }).click();
    await expect(page.getByText("Elena Popescu")).toBeVisible();

    // Verify SQL LIKE/ILIKE wildcard `%` does not match all users
    const searchInput = page.getByRole("textbox", { name: "Search users by name or email" });
    await searchInput.fill("%");
    await expect(page.getByText("No users match the current filters.")).toBeVisible();
    await page.getByRole("button", { name: "Reset" }).click();
    await expect(page.getByText("Elena Popescu")).toBeVisible();

    // Invite a new user (no admin-supplied password) and activate via captured email link
    await page.getByRole("button", { name: "Invite user" }).click();
    await page.getByLabel("Full name").fill("E2E Invited Operator");
    await page.getByLabel("Email address").fill("e2e.invited@acme.dev");
    await page.getByRole("button", { name: "Send invitation" }).click();
    await expect(page.getByText("e2e.invited@acme.dev", { exact: true })).toBeVisible();

    const capturedAfterInvite = readCapturedEmails();
    const inviteEmail = capturedAfterInvite.find(
      (msg) => msg.to === "e2e.invited@acme.dev" && msg.tag === "user-invite"
    );
    expect(inviteEmail?.actionUrl).toMatch(/\/reset-password\?token=.+&invited=1/);

    // Complete invite activation in an isolated browser context and sign in as the invited user
    const invitedContext = await browser.newContext({ baseURL: ORIGIN });
    const invitedPage = await invitedContext.newPage();
    await invitedPage.goto(inviteEmail!.actionUrl!);
    await expect(invitedPage.getByText("Accept your invitation")).toBeVisible();
    await invitedPage.getByLabel("New password", { exact: true }).fill("InvitedPass123!");
    await invitedPage.getByLabel("Confirm new password", { exact: true }).fill("InvitedPass123!");
    await invitedPage.getByRole("button", { name: "Set password & activate" }).click();
    await expect(invitedPage).toHaveURL(/\/sign-in/);

    await invitedPage.getByLabel("Email address", { exact: true }).fill("e2e.invited@acme.dev");
    await invitedPage.getByLabel("Password", { exact: true }).fill("InvitedPass123!");
    await invitedPage.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(invitedPage).toHaveURL(/\/dashboard$/);

    // Verify invited viewer RBAC: cannot access admin user detail API (403) or create/edit/delete projects (403)
    const viewerUserDetailRes = await invitedPage.request.get("/api/users/seed-user-04");
    expect(viewerUserDetailRes.status()).toBe(403);

    const viewerCreateProject = await invitedPage.request.post("/api/projects", {
      headers: { origin: ORIGIN },
      data: { name: "Blocked Viewer Project", status: "active" },
    });
    expect(viewerCreateProject.status()).toBe(403);

    const viewerEditProject = await invitedPage.request.patch("/api/projects/seed-project-01", {
      headers: { origin: ORIGIN },
      data: { status: "paused" },
    });
    expect(viewerEditProject.status()).toBe(403);

    const viewerDeleteProject = await invitedPage.request.delete("/api/projects/seed-project-01", {
      headers: { origin: ORIGIN },
    });
    expect(viewerDeleteProject.status()).toBe(403);

    await invitedPage.goto("/dashboard/users/seed-user-04");
    await expect(invitedPage.getByText("Administrator access required")).toBeVisible();

    await invitedPage.goto("/dashboard/projects");
    await expect(invitedPage.getByText("Read-only view")).toBeVisible();
    await expect(invitedPage.getByRole("button", { name: "New project" })).toHaveCount(0);
    await invitedContext.close();

    // Change role & suspend the invited user back in the admin session
    await page.getByRole("button", { name: "Actions for E2E Invited Operator" }).click();
    await page.getByRole("menuitem", { name: "Change role" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /Editor/i })
      .click();
    await page.getByRole("dialog").getByRole("button", { name: "Save role" }).click();
    await expect(page.getByText("Updated E2E Invited Operator's role to Editor.")).toBeVisible();

    await page.getByRole("button", { name: "Actions for E2E Invited Operator" }).click();
    await page.getByRole("menuitem", { name: "Suspend user" }).click();
    await page.getByLabel("Reason (recorded in audit log)").fill("E2E verification check");
    await page.getByRole("button", { name: "Suspend & revoke sessions" }).click();
    await expect(page.getByText("E2E verification check")).toBeVisible();

    // Verify Users CSV export endpoint returns safe CSV
    const csvResponse = await page.request.get("/api/users/export?role=admin");
    expect(csvResponse.status()).toBe(200);
    expect(csvResponse.headers()["content-type"]).toContain("text/csv");
    const csvText = await csvResponse.text();
    expect(csvText).toContain("ID,Name,Email,Role");
    expect(csvText).toContain("admin@shadcn-better-admin.dev");

    // 5. Admin User Detail page (/dashboard/users/[id]): sessions, remove 2FA, force password reset
    await searchInput.fill("daniel.kim@acme.dev");
    await expect(page.getByText("Daniel Kim")).toBeVisible();
    await page.getByRole("link", { name: "Daniel Kim" }).click();
    await expect(page).toHaveURL(/\/dashboard\/users\/seed-user-04$/);
    await expect(page.getByRole("heading", { name: "Daniel Kim", level: 1 })).toBeVisible();
    await expect(page.getByText("2FA Enabled")).toBeVisible();
    await expect(page.getByText("seed-session-daniel-chrome")).toBeVisible();
    await expect(page.getByText("seed-session-daniel-firefox")).toBeVisible();

    // Revoke one single session via AlertDialog
    await page.getByRole("button", { name: "Revoke", exact: true }).first().click();
    await expect(page.getByText("Revoke this session?")).toBeVisible();
    await page.getByRole("button", { name: "Revoke session" }).click();
    await expect(page.getByText("Session revoked immediately.")).toBeVisible();

    // Remove 2FA (lost device) via AlertDialog -> critical audit event
    await page.getByRole("button", { name: "Remove 2FA" }).click();
    await expect(page.getByText("Remove 2FA for Daniel Kim?")).toBeVisible();
    await page.getByLabel("Recovery ticket / reason (audit log)").fill("Lost phone IT-901");
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove 2FA" }).click();
    await expect(page.getByText("2FA Off")).toBeVisible();
    await expect(page.getByText("2FA removed by admin").first()).toBeVisible();

    // Force password reset via AlertDialog -> revokes remaining session + emails link + critical audit
    await page.getByRole("button", { name: "Force reset" }).click();
    await expect(page.getByText("Force password reset for Daniel Kim?")).toBeVisible();
    await page
      .getByLabel("Reason (optional, recorded in audit log)")
      .fill("Credential rotation check");
    await page.getByRole("button", { name: "Force reset & revoke sessions" }).click();
    await expect(page.getByText("No active sessions for this user.")).toBeVisible();
    await expect(page.getByText("Password reset forced").first()).toBeVisible();

    const capturedAfterReset = readCapturedEmails();
    const forcedResetEmail = capturedAfterReset.find(
      (msg) => msg.to === "daniel.kim@acme.dev" && msg.tag === "password-reset"
    );
    expect(forcedResetEmail?.actionUrl).toMatch(/\/reset-password\?token=/);

    // Return to Users & RBAC
    await page.getByRole("link", { name: "Back to Users & RBAC" }).click();
    await expect(page).toHaveURL(/\/dashboard\/users$/);

    // Verify admin CANNOT impersonate another admin (Maya Chen: seed-user-01) -> 403
    const impAdminRes = await page.request.post("/api/auth/admin/impersonate-user", {
      headers: { origin: ORIGIN },
      data: { userId: "seed-user-01" },
    });
    expect(impAdminRes.status()).toBe(403);

    // Verify last-admin protection on bulk route (all 4 seeded admins -> 409)
    const bulkAllAdminsRes = await page.request.post("/api/users/bulk", {
      headers: { origin: ORIGIN },
      data: {
        action: "ban",
        userIds: ["seed-user-demo-admin", "seed-user-01", "seed-user-02", "seed-user-03"],
      },
    });
    expect(bulkAllAdminsRes.status()).toBe(409);

    // Verify last-admin protection on single [id] route: demote 3 other admins, then try to demote/ban sole remaining admin -> 409
    for (const adminId of ["seed-user-01", "seed-user-02", "seed-user-03"]) {
      const res = await page.request.patch(`/api/users/${adminId}`, {
        headers: { origin: ORIGIN },
        data: { action: "set_role", role: "editor" },
      });
      expect(res.status()).toBe(200);
    }
    const soleAdminDemote = await page.request.patch("/api/users/seed-user-demo-admin", {
      headers: { origin: ORIGIN },
      data: { action: "set_role", role: "viewer" },
    });
    expect(soleAdminDemote.status()).toBe(409);

    const soleAdminBan = await page.request.patch("/api/users/seed-user-demo-admin", {
      headers: { origin: ORIGIN },
      data: { action: "ban", banReason: "Should be blocked" },
    });
    expect(soleAdminBan.status()).toBe(409);

    const builtInSoleAdminDemote = await page.request.post("/api/auth/admin/set-role", {
      headers: { origin: ORIGIN },
      data: { userId: "seed-user-demo-admin", role: "viewer" },
    });
    expect(builtInSoleAdminDemote.status()).toBe(409);

    for (const adminId of ["seed-user-01", "seed-user-02", "seed-user-03"]) {
      const res = await page.request.patch(`/api/users/${adminId}`, {
        headers: { origin: ORIGIN },
        data: { action: "set_role", role: "admin" },
      });
      expect(res.status()).toBe(200);
    }

    // 6. Admin Impersonation ("View as User"), Editor Projects RBAC, security lock (403 + UI disabled), and audit attribution
    await searchInput.fill("sofia.martinez@acme.dev");
    await expect(page.getByText("Sofia Martinez")).toBeVisible();
    await page.getByRole("button", { name: "Actions for Sofia Martinez" }).click();
    await page.getByRole("menuitem", { name: "Impersonate user" }).click();
    await page.getByRole("button", { name: "Start impersonation" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText(/Viewing as/i)).toBeVisible();
    await expect(page.getByRole("button", { name: "Stop impersonating" })).toBeVisible();

    // Verify Editor RBAC on Projects: CAN create (201) and edit (200), CANNOT delete (403)
    const editorCreateProj = await page.request.post("/api/projects", {
      headers: { origin: ORIGIN },
      data: { name: "Editor Created Project", status: "active" },
    });
    expect(editorCreateProj.status()).toBe(201);
    const createdProjJson = (await editorCreateProj.json()) as { project: { id: string } };
    const editorProjId = createdProjJson.project.id;

    const editorEditProj = await page.request.patch(`/api/projects/${editorProjId}`, {
      headers: { origin: ORIGIN },
      data: { status: "paused" },
    });
    expect(editorEditProj.status()).toBe(200);

    const editorDeleteProj = await page.request.delete(`/api/projects/${editorProjId}`, {
      headers: { origin: ORIGIN },
    });
    expect(editorDeleteProj.status()).toBe(403);

    // While impersonating: verify security endpoints are blocked with 403
    const impRevokeOthers = await page.request.delete("/api/security/sessions", {
      headers: { origin: ORIGIN },
    });
    expect(impRevokeOthers.status()).toBe(403);

    const impRevokeSingle = await page.request.delete("/api/security/sessions/seed-session-macos", {
      headers: { origin: ORIGIN },
    });
    expect(impRevokeSingle.status()).toBe(403);

    const impChangePw = await page.request.post("/api/auth/change-password", {
      headers: { origin: ORIGIN },
      data: { currentPassword: "DemoUser1234!", newPassword: "NewPassword123!" },
    });
    expect(impChangePw.status()).toBe(403);

    const impEnable2fa = await page.request.post("/api/auth/two-factor/enable", {
      headers: { origin: ORIGIN },
      data: { password: "DemoUser1234!" },
    });
    expect(impEnable2fa.status()).toBe(403);

    const impChangeEmail = await page.request.post("/api/auth/change-email", {
      headers: { origin: ORIGIN },
      data: { newEmail: "hijack@evil.example" },
    });
    expect(impChangeEmail.status()).toBe(403);

    const impCreateApiKey = await page.request.post("/api/security/api-keys", {
      headers: { origin: ORIGIN },
      data: { name: "Blocked Key", scopes: ["projects:read"], expiresIn: "30d" },
    });
    expect(impCreateApiKey.status()).toBe(403);

    const impRevokeApiKey = await page.request.delete("/api/security/api-keys/nonexistent", {
      headers: { origin: ORIGIN },
    });
    expect(impRevokeApiKey.status()).toBe(403);

    const impPasskeyRegOpts = await page.request.get("/api/auth/passkey/generate-register-options");
    expect(impPasskeyRegOpts.status()).toBe(403);

    const impPasskeyDelete = await page.request.post("/api/auth/passkey/delete-passkey", {
      headers: { origin: ORIGIN },
      data: { id: "nonexistent" },
    });
    expect(impPasskeyDelete.status()).toBe(403);

    // Visit Security Settings while impersonating: verify lock notice and disabled buttons
    await sidebarNav.getByRole("link", { name: "Security & 2FA", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/settings\/security/);
    await expect(
      page.getByText(/Account security controls .* are locked while impersonating/i)
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Add passkey" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Update password" })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Revoke other sessions/i })).toBeDisabled();

    // Visit API Keys while impersonating: verify lock notice and disabled create button
    await sidebarNav.getByRole("link", { name: "API Keys", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/settings\/api-keys/);
    await expect(
      page.getByText(/API key creation and revocation are locked while impersonating/i)
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Create API key" })).toBeDisabled();

    // Perform an allowed non-security mutation while impersonating (density preference) to verify centralized audit attribution
    const impPrefRes = await page.request.patch("/api/profile/preferences", {
      headers: { origin: ORIGIN },
      data: { density: "compact" },
    });
    expect(impPrefRes.status()).toBe(200);

    // Stop impersonating and return to Demo Admin
    await page.getByRole("button", { name: "Stop impersonating" }).click();
    await expect(page).toHaveURL(/\/dashboard\/users/);
    await expect(page.getByRole("button", { name: "Stop impersonating" })).toHaveCount(0);

    // Clean up the editor-created project as Admin (200)
    const adminCleanupProj = await page.request.delete(`/api/projects/${editorProjId}`, {
      headers: { origin: ORIGIN },
    });
    expect(adminCleanupProj.status()).toBe(200);

    // 7. Audit Logs: verify impersonation attribution ("via admin@shadcn-better-admin.dev") + filters + JSON drawer
    await sidebarNav.getByRole("link", { name: "Audit Logs", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/audit-logs/);
    await expect(page.getByRole("heading", { name: "Security & Audit Logs" })).toBeVisible();
    await expect(page.getByText("Impersonation stopped").first()).toBeVisible();

    const profileUpdatedRow = page
      .locator("tbody tr")
      .filter({ hasText: "Profile updated" })
      .filter({ hasText: "sofia.martinez@acme.dev" })
      .first();
    await expect(profileUpdatedRow).toBeVisible();
    await profileUpdatedRow.getByRole("button", { name: "Inspect" }).click();
    await expect(page.getByText("via admin@shadcn-better-admin.dev")).toBeVisible();
    await expect(page.getByText("Metadata JSON")).toBeVisible();
    await page.getByRole("button", { name: "Close panel" }).click();

    await page.getByRole("combobox", { name: "Filter by severity" }).click();
    await page.getByRole("option", { name: "Critical" }).click();
    await expect(page).toHaveURL(/severity=critical/);
    await page.reload();
    await expect(page).toHaveURL(/severity=critical/);

    // 8. Account Security (as real Admin): Active Sessions + AlertDialog revocation
    await sidebarNav.getByRole("link", { name: "Security & 2FA", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/settings\/security/);
    await expect(page.getByText("Two-Factor Authentication (TOTP)")).toBeVisible();
    await expect(page.getByText("Passkeys & Security Keys")).toBeVisible();
    await expect(page.getByText("Active Sessions", { exact: true })).toBeVisible();
    await expect(page.getByText("Current session")).toBeVisible();

    const revokeButtons = page.getByRole("button", { name: "Revoke", exact: true });
    const initialRevokeCount = await revokeButtons.count();
    expect(initialRevokeCount).toBeGreaterThan(0);
    await revokeButtons.first().click();
    await expect(page.getByText("Revoke this session?")).toBeVisible();
    await page.getByRole("button", { name: "Revoke session" }).click();
    await expect(revokeButtons).toHaveCount(initialRevokeCount - 1);

    // 8b. API Keys: Create copy-once key -> Bearer GET & POST /api/projects -> Admin revoke on /dashboard/users/[id] -> 401
    await sidebarNav.getByRole("link", { name: "API Keys", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/settings\/api-keys/);
    await expect(page.getByRole("heading", { name: "API Keys", level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Create API key" }).click();
    await page.getByLabel("Key name").fill("E2E Automation Key");
    await page.getByRole("checkbox", { name: /Write projects/i }).click();
    await page.getByRole("button", { name: "Create key" }).click();

    const rawApiKey = await page.locator("#revealed-api-key").inputValue();
    expect(rawApiKey).toMatch(/^sba_[A-Za-z0-9_-]{32,}$/);
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText("E2E Automation Key", { exact: true })).toBeVisible();

    // Verify Bearer token works in a fresh cookieless request context (no cookies, no Origin header)
    const apiContext = await browser.newContext({ baseURL: ORIGIN });
    const bearerGetRes = await apiContext.request.get("/api/projects", {
      headers: { authorization: `Bearer ${rawApiKey}` },
    });
    expect(bearerGetRes.status()).toBe(200);
    const bearerGetJson = (await bearerGetRes.json()) as { projects: Array<{ name: string }> };
    expect(bearerGetJson.projects.length).toBeGreaterThan(0);

    const bearerPostRes = await apiContext.request.post("/api/projects", {
      headers: { authorization: `Bearer ${rawApiKey}` },
      data: { name: "E2E API Key Project", status: "active" },
    });
    expect(bearerPostRes.status()).toBe(201);
    const bearerPostJson = (await bearerPostRes.json()) as { project: { id: string } };
    const apiCreatedProjectId = bearerPostJson.project.id;

    // Clean up API-key created project as Admin
    const cleanupApiProject = await page.request.delete(`/api/projects/${apiCreatedProjectId}`, {
      headers: { origin: ORIGIN },
    });
    expect(cleanupApiProject.status()).toBe(200);

    // Verify Admin User Detail lists the key and allows emergency revocation
    await page.goto("/dashboard/users/seed-user-demo-admin");
    await expect(page.getByText("E2E Automation Key", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Revoke key" }).first().click();
    await expect(page.getByText(/Revoke API key .*E2E Automation Key/)).toBeVisible();
    await page.getByRole("alertdialog").getByRole("button", { name: "Revoke API key" }).click();
    await expect(page.getByText('Revoked API key "E2E Automation Key".')).toBeVisible();

    // Revoked key is rejected immediately with 401
    const bearerAfterRevoke = await apiContext.request.get("/api/projects", {
      headers: { authorization: `Bearer ${rawApiKey}` },
    });
    expect(bearerAfterRevoke.status()).toBe(401);
    await apiContext.close();

    // 9. Profile & Preferences: Theme switching & Display Density persistence
    await sidebarNav.getByRole("link", { name: "Profile & Preferences", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard\/settings\/profile/);
    await page.getByRole("button", { name: /Dark Obsidian charcoal/i }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("button", { name: /Light Pure white/i }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);

    await page.getByRole("button", { name: /Compact/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
    // The attribute changes before the PATCH finishes, and reloading earlier would abort the save.
    await expect(page.getByText("Display density set to compact.")).toBeVisible();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
    await page.getByRole("button", { name: /Comfortable/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-density", "comfortable");

    // 10. Command Palette (Ctrl+K)
    await page.keyboard.press("Control+k");
    await expect(page.getByPlaceholder("Type a command or navigate...")).toBeVisible();
    await page.keyboard.press("Escape");

    // 11. Verify zero runtime console/page/CSP errors
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("registers a WebAuthn passkey, signs in passwordlessly via Passkey, and removes it with audit coverage", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });

    const cdp = await page.context().newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });

    try {
      // 1. Sign in as Demo Admin and register a passkey
      await page.goto("/sign-in");
      await page.getByRole("button", { name: "Demo login" }).click();
      await expect(page).toHaveURL(/\/dashboard$/);

      await page.goto("/dashboard/settings/security");
      await expect(page.getByText("Passkeys & Security Keys")).toBeVisible();
      await page.getByRole("button", { name: "Add passkey" }).click();
      await page.getByLabel("Authenticator label").fill("E2E Virtual Touch ID");
      await page.getByRole("button", { name: "Register passkey" }).click();
      await expect(page.getByText("E2E Virtual Touch ID", { exact: true })).toBeVisible();
      await expect(page.getByText("1 registered")).toBeVisible();

      // 2. Sign out and sign back in using the Passkey button
      const signOutRes = await page.request.post("/api/auth/sign-out", {
        headers: { origin: ORIGIN },
      });
      expect(signOutRes.status()).toBe(200);

      await page.goto("/sign-in");
      await expect(page.getByRole("button", { name: "Sign in with Passkey" })).toBeVisible();
      await page.getByRole("button", { name: "Sign in with Passkey" }).click();
      await expect(page).toHaveURL(/\/dashboard$/);

      // 3. Delete the passkey via AlertDialog
      await page.goto("/dashboard/settings/security");
      await expect(page.getByText("E2E Virtual Touch ID", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Delete", exact: true }).first().click();
      await expect(page.getByText(/Remove passkey .*E2E Virtual Touch ID/)).toBeVisible();
      await page.getByRole("alertdialog").getByRole("button", { name: "Remove passkey" }).click();
      await expect(page.getByText("None registered")).toBeVisible();

      // 4. Verify passkey audit events were recorded automatically
      await page.goto("/dashboard/audit-logs");
      await expect(page.getByText("Passkey removed").first()).toBeVisible();
      await expect(page.getByText("Signed in with passkey").first()).toBeVisible();
      await expect(page.getByText("Passkey registered").first()).toBeVisible();

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await cdp
        .send("WebAuthn.removeVirtualAuthenticator", { authenticatorId })
        .catch(() => undefined);
    }
  });

  test("enforces Better Auth rate limit (429) on password reset requests", async ({ request }) => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      const res = await request.post("/api/auth/request-password-reset", {
        headers: { origin: ORIGIN },
        data: {
          email: "ratelimit-check@acme.dev",
          redirectTo: `${ORIGIN}/reset-password`,
        },
      });
      statuses.push(res.status());
    }
    expect(statuses.slice(0, 5).every((code) => code !== 429)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});
