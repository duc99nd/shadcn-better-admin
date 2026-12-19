# AGENTS.md — shadcn-better-admin

Canonical engineering instructions for AI coding agents and contributors working on **shadcn-better-admin**, a security-first Next.js 16 admin dashboard starter built around real Better Auth, Drizzle ORM, and shadcn/ui.

---

## 1. Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack, `src/proxy.ts`), React 19, TypeScript strict (`noUncheckedIndexedAccess`, `@typescript-eslint/no-explicit-any: error`)
- **UI & Styling:** Tailwind CSS v4 (`src/app/globals.css`), shadcn/ui (Radix primitives), `lucide-react`, `next-themes`, `cmdk`, `input-otp`, `sonner`, Recharts (`src/components/ui/chart.tsx`)
- **Auth & RBAC:** `better-auth` v1.7 (`emailAndPassword`, conditional OAuth, `twoFactor` TOTP + backup codes, `admin` RBAC + impersonation, `nextCookies`)
- **Data & State:** Drizzle ORM (`@libsql/client` local SQLite default, PostgreSQL-ready via `docs/postgresql.md`), TanStack Table v8, `nuqs` (URL query state), Zod v4
- **Quality & Testing:** ESLint (`--max-warnings 0`), Prettier (`prettier-plugin-tailwindcss`), Vitest, Playwright

---

## 2. Directory Map

```text
src/
├── proxy.ts                         # Edge cookie check for /dashboard/:path*
├── db/
│   ├── index.ts                     # Drizzle + libSQL singleton
│   ├── schema.ts                    # Better Auth + auditLog + userPreference tables
│   └── seed.ts                      # Idempotent demo seed (Demo Admin + 25 users + 45 logs)
├── lib/
│   ├── auth.ts                      # Better Auth config + hooks.after auto-audit middleware
│   ├── auth-client.ts               # Better Auth React client (adminClient + twoFactorClient)
│   ├── auth-guard.ts                # verifySameOrigin(), requireActiveSession(), requireAdminSession()
│   ├── permissions.ts               # Access control statements and admin/editor/viewer roles
│   ├── audit.ts                     # Server recordAuditLog() + request context helper
│   ├── audit-constants.ts           # Client-safe audit actions and human-readable labels
│   ├── csv.ts                       # RFC 4180 CSV serializer with formula-injection protection
│   ├── sql-utils.ts                 # Parameterized SQL LIKE wildcard escaping (sqlLikeContains)
│   ├── redirect.ts                  # Same-origin callbackUrl sanitization (getSafeCallbackUrl)
│   ├── dashboard-queries.ts         # Real SQLite aggregations for /dashboard overview
│   ├── navigation.ts                # Sidebar groups, dynamic breadcrumbs, route matchers
│   └── env.ts                       # Typed environment access + production secret guard
├── components/
│   ├── ui/                          # shadcn/ui primitives (Radix + Tailwind v4)
│   ├── shell/                       # AdminShell, SidebarNav, Topbar, CommandPalette, ThemeToggle
│   ├── auth/                        # Sign-in, Sign-up, Forgot/Reset Password, 2FA Challenge
│   ├── dashboard/                   # Overview Recharts visualizations
│   ├── users/                       # TanStack Users & RBAC DataTable + dialogs
│   ├── audit/                       # Audit Logs table + JSON detail drawer
│   └── settings/                    # 2FA/Sessions security panel + Profile/Density settings
└── app/
    ├── (auth)/                      # Public auth routes (redirects signed-in users)
    ├── dashboard/                   # Server-protected admin shell + 5 core screens
    └── api/                         # Better Auth catch-all + custom REST & CSV export handlers
```

---

## 3. Five Non-Negotiable Security Invariants

1. **Authoritative server-side auth & impersonation isolation:**
   - Never rely solely on `src/proxy.ts` or client UI hiding. Every Server Component under `/dashboard/**` and every custom API route MUST authenticate via `requireActiveSession()`, `requireNonImpersonatedSession()`, or `requireAdminSession()` (`src/lib/auth-guard.ts`).
   - Keep Better Auth `session.cookieCache.enabled = false` so user bans, role downgrades, and session revocations take effect immediately.
   - Keep `allowImpersonatingAdmins: false` and block security-sensitive account mutations (password, 2FA, email, session revocation) with HTTP `403` whenever `session.impersonatedBy` is set.
   - Enforce `assertAdminsRemain(tx, ...)` inside `db.transaction(...)` so neither single-user nor bulk role/ban mutations can leave 0 active administrators (`409 Conflict`).
2. **Same-origin CSRF & reverse-proxy discipline on every custom mutation:**
   - Every custom `POST`, `PATCH`, `PUT`, and `DELETE` route handler under `src/app/api/**` (outside Better Auth's built-in `/api/auth/[...all]`) MUST call `verifySameOrigin(request)` before reading the body or touching the database.
   - Only trust `X-Forwarded-Host` / `X-Forwarded-Proto` / `X-Forwarded-For` when `TRUST_PROXY="true"` is explicitly configured.
   - Preserve per-request CSP nonces in `src/proxy.ts` and production-only `Strict-Transport-Security` in `next.config.ts`.
3. **Centralized audit logging with impersonation attribution & zero secret leakage:**
   - Every custom API route MUST record mutations via `guard.recordAudit(request, ...)` (returned by `src/lib/auth-guard.ts`) so `metadata.impersonatedBy` (`{ id, email }`) is attached automatically whenever impersonating.
   - Never store raw session tokens, passwords, TOTP secrets, or backup codes in `audit_log`, never log password reset URLs when `NODE_ENV === "production"`, and never bundle or expose demo credentials when `NODE_ENV === "production"` and `DEMO_MODE !== "true"`.
   - Enforce `canInspectAuditLogs(role)` consistently across UI, JSON APIs, search predicates, and CSV exports so `viewer` users never access IP addresses, User-Agent strings, or metadata payloads.
4. **Strict input, query, redirect, and export sanitization:**
   - Validate all API payloads and query parameters with Zod.
   - Use `sqlLikeContains()` (`src/lib/sql-utils.ts`) for all `LIKE` searches so `%`, `_`, and `\` are treated as literals.
   - Sanitize all post-auth redirect URLs with `getSafeCallbackUrl()` (`src/lib/redirect.ts`).
   - Serialize all CSV exports with `toCsv()` (`src/lib/csv.ts`) to neutralize formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`).
   - Wrap multi-table writes (such as user + credential account creation) in `db.transaction(...)`.
5. **SQLite ↔ PostgreSQL portability:**
   - Keep queries written in standard Drizzle query builders (`eq`, `and`, `or`, `inArray`, `count`, `desc`, `asc`) without SQLite-only pragma hacks in application routes so teams can switch to PostgreSQL using `docs/postgresql.md`.

---

## 4. UI & Design System Guardrails (`DESIGN.md`)

- Follow **Industrial Precision**: neutral Zinc canvas (`#FFFFFF` / `#09090B`), hairline `1px` borders, restrained **Signal Blue** (`#2563EB` / `#3B82F6`) strictly for focus rings, active indicators, and primary chart series.
- Zero purple/neon gradients, zero glassmorphism blobs, zero gratuitous animations.
- Apply `tabular-nums` and `font-mono` to KPI numbers, timestamps, IP addresses, OTP slots, and JSON viewers.
- Respect both `comfortable` and `compact` density modes (`data-density` on `AdminShell` and `<html>`).
- Require explicit `AlertDialog` confirmation for irreversible or high-impact destructive actions.
- Keep `src/lib/audit-constants.ts` (and any module imported by `"use client"` components) free of Node.js or database imports.

---

## 5. Verification Commands

Run all checks before opening a pull request or cutting a release:

```bash
npm run lint           # ESLint with --max-warnings 0
npm run typecheck      # Strict TypeScript check (tsc --noEmit)
npm run format:check   # Prettier + Tailwind class sorting check
npm run test           # Vitest unit & security tests
npm run build          # Next.js 16 Turbopack production build
npm run test:e2e       # Playwright end-to-end smoke suite
```

Project-specific workflows are documented in `.agents/skills/`:

- `add-admin-module` — end-to-end checklist for adding a new admin feature
- `security-auth-review` — security audit checklist for auth, RBAC, and exports
- `industrial-ui-polish` — UI craft and WCAG 2.2 AA compliance checklist
