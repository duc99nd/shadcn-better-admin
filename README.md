# shadcn-better-admin

[![CI](https://github.com/duc99nd/shadcn-better-admin/actions/workflows/ci.yml/badge.svg)](https://github.com/duc99nd/shadcn-better-admin/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-zinc.svg)](LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-09090B.svg)](https://nextjs.org)
[![Better Auth](https://img.shields.io/badge/Auth-Better_Auth_1.7-2563EB.svg)](https://www.better-auth.com)
[![Sponsor](https://img.shields.io/badge/Sponsor-%E2%9D%A4-ea4aaa.svg)](https://github.com/sponsors/duc99nd)

A production-ready **modern AdminLTE starter** built with **Next.js 16**, **Tailwind CSS v4**, **shadcn/ui**, **Drizzle ORM**, and **Better Auth** — featuring real **Passkeys / WebAuthn**, **2FA TOTP + Backup Codes**, **Scoped Hashed API Keys**, **RBAC**, **Admin Impersonation**, **Authoritative Session Revocation**, and **Automatic Audit Logs** instead of static mock JSON.

Clone and launch a live demo in **two commands** with zero database setup (local SQLite auto-bootstrapped and seeded by default; PostgreSQL migration guide included).

---

## Screenshots

| Dark Mode (Overview)                                 | Light Mode (Overview)                                  |
| ---------------------------------------------------- | ------------------------------------------------------ |
| ![Overview Dark](docs/screenshots/overview-dark.png) | ![Overview Light](docs/screenshots/overview-light.png) |

| Users & RBAC DataTable                           | Admin User Detail & Recovery                           |
| ------------------------------------------------ | ------------------------------------------------------ |
| ![Users & RBAC](docs/screenshots/users-dark.png) | ![User Detail](docs/screenshots/user-detail-light.png) |

| Projects CRUD (Reference Module)                | Account Security (2FA & Active Sessions)               |
| ----------------------------------------------- | ------------------------------------------------------ |
| ![Projects](docs/screenshots/projects-dark.png) | ![Security & 2FA](docs/screenshots/security-light.png) |

---

## Quickstart (2 Commands)

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first start, `scripts/bootstrap.mjs` automatically creates `.env.local` (with a random 32-byte `BETTER_AUTH_SECRET`), pushes the Drizzle SQLite schema, and seeds the database:

- **Demo Admin:** `admin@shadcn-better-admin.dev` / `Admin1234!` (one-click **Demo login** button when `DEMO_MODE=true`)
- **25 realistic team users** across `admin`, `editor`, and `viewer` roles (active, suspended, 2FA enabled/disabled)
- **45 security audit events** across 14 days + **2 sample secondary sessions** to test session revocation immediately

> Works with `npm`, `pnpm`, or `bun`. Reset demo data at any time with `npm run db:reset`.

---

## Why This Starter Instead of Static UI Templates?

| Capability            | Static Admin Templates     | **shadcn-better-admin**                                                                                            |
| --------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Authentication        | Mocked form or none        | Real **Better Auth v1.7** (Email/Password, **Passkeys / WebAuthn**, OAuth-ready GitHub/Google, Reset Password)     |
| Two-Factor Auth       | Static badge               | Real **TOTP QR code + 6-slot `input-otp` + 8 single-use Backup Codes** + optional **HIBP breached-password check** |
| Machine / CI Access   | None or plaintext tokens   | **SHA-256 hashed scoped API Keys** (`sba_...`) with copy-once reveal, RBAC ceiling, and admin revocation           |
| Access Control        | Client-side hidden buttons | Server-enforced **RBAC (`admin`, `editor`, `viewer`)** + **Admin Impersonation ("View as User")**                  |
| Session Security      | Stateless / stale cookies  | **Authoritative DB sessions** (`cookieCache: false`) — bans & revokes take instant effect                          |
| Audit Trail           | Hardcoded JSON array       | **Automatic `hooks.after` + API audit logging** with JSON drawer & viewer redaction                                |
| Data Tables & Exports | Client-only arrays         | Server-side **TanStack Table v8**, URL-synced filters (`nuqs`), **formula-safe CSV export**                        |
| Design Discipline     | Generic purple gradients   | **Industrial Precision** (`DESIGN.md`), WCAG 2.2 AA, `tabular-nums`, Light/Dark + Density                          |

---

## Core Screens & Features

1. **Overview (`/dashboard`)** — 4 live database KPI cards with 7-day deltas, Recharts 14-day Activity AreaChart & RBAC/2FA BarChart, Recent Security Events table, Quick Actions, and Runtime Security Posture card (auto-displays SQLite or PostgreSQL).
2. **Users & RBAC (`/dashboard/users` & `/dashboard/users/[id]`)** — Server-side search (`LIKE`/`ILIKE` wildcard-escaped), role/status/2FA filters synced to URL via `nuqs`, sorting, pagination, invite-only user creation (sends single-use set-password email), Change Role modal, session-revoking Ban/Unban modal, Bulk Actions with `AlertDialog`, Admin Impersonation, CSV export, and an **admin-only User Detail page** (`/dashboard/users/[id]`) featuring active session revocation, **Force Password Reset**, **Lost-Device 2FA Removal** (critical audit event), and user-scoped audit history.
3. **Projects (`/dashboard/projects`)** — Reference copyable CRUD module demonstrating role-based permissions (`viewer` read-only, `editor` create/edit, `admin` delete), `nuqs` URL-synced filters/sort/pagination, inline Zod validation, `AlertDialog` delete confirmation, and formula-safe CSV export.
4. **Security & Audit Logs (`/dashboard/audit-logs`)** — Automatically captures sign-ins, failed logins, email verification, invitations, 2FA enable/verify/fail/disable/admin-removal, forced password resets, role changes, bans, impersonation, project CRUD, and session revocations. Filter by action/actor/category/severity + slide-over JSON Detail Drawer (`via <admin>` attribution) + role-safe CSV export.
5. **Account Security (`/dashboard/settings/security`)** — Enable/disable TOTP 2FA with scannable QR code & manual key, register/delete **Passkeys & Security Keys (WebAuthn)** with passwordless sign-in on `/sign-in`, regenerate/download 8 backup codes, change password with optional session revocation, and revoke individual or all other active sessions (zero raw session tokens ever sent to the browser).
6. **API Keys (`/dashboard/settings/api-keys`)** — Create scoped personal access tokens (`projects:read`, `projects:write`) hashed with SHA-256 and verified via `crypto.timingSafeEqual`, shown once at creation, bounded by the owner's RBAC role, audited on every call, and revocable by the owner or by administrators on `/dashboard/users/[id]`.
7. **Profile & Preferences (`/dashboard/settings/profile`)** — Update display name and strict `https://` avatar URL, switch Light/Dark/System themes, and toggle persistent `comfortable` / `compact` interface density.
8. **Modern Admin Shell** — Collapsible desktop sidebar (cookie-persisted without SSR flicker), mobile `Sheet` drawer, dynamic Topbar breadcrumbs, and global **`⌘K` / `Ctrl+K` Command Palette**.

---

## Architecture & Security

```text
src/
├── proxy.ts                # Next.js 16 edge cookie check for /dashboard/**
├── db/                     # Drizzle ORM schema, libSQL client, idempotent seed
├── lib/                    # Better Auth, RBAC, CSRF guard, audit engine, CSV/SQL utils
├── components/             # shadcn/ui primitives, AdminShell, 5 dashboard modules
└── app/                    # (auth) routes, /dashboard/** server-guarded pages, /api/**
```

- **HTTP Security Headers & Per-Request CSP Nonce:** `next.config.ts` sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and production-only `Strict-Transport-Security`; `src/proxy.ts` generates a cryptographic per-request nonce for `Content-Security-Policy` (`default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`).
- **Same-Origin CSRF Guard & `TRUST_PROXY`:** `verifySameOrigin` enforces same-origin `Origin`/`Referer` checks on every custom `POST`/`PATCH`/`DELETE` API route. By default it validates only against the request URL and `BETTER_AUTH_URL`; set `TRUST_PROXY="true"` in `.env` **only** when deployed behind a trusted reverse proxy (Vercel, Cloudflare, Nginx) that overwrites `X-Forwarded-Host`, `X-Forwarded-Proto`, and `X-Forwarded-For`. Without it the app cannot see client IPs: Better Auth rate limits fall back to one shared bucket per endpoint (one client can lock sign-in for everyone) and audit logs record `127.0.0.1`. Almost every production deployment sits behind a proxy, so set it there; the server logs a warning at startup in production when it is missing.
- **Distributed Rate Limiting & Breached-Password Screening:** Better Auth `rateLimit` is explicitly enabled with strict per-endpoint rules for `/sign-in/email` (10/60s), `/passkey/verify-authentication` (10/60s), `/two-factor/verify-totp` (5/60s), `/two-factor/verify-backup-code` (5/60s), `/request-password-reset` and `/forget-password` (5/300s). Set `RATE_LIMIT_STORAGE="database"` to share buckets across replicas via the `rate_limit` table (default `"memory"` is per-process). Opt in to Have I Been Pwned k-anonymity password screening on sign-up, reset, and password change via `ENABLE_HIBP_CHECK="true"`.
- **Impersonation Isolation & Last-Admin Protection:** Admins cannot impersonate other admins (`allowImpersonatingAdmins: false`), security-sensitive account actions (password, 2FA, passkeys, API keys, email, session revocation) return `403` while impersonating, all impersonated API writes automatically attach `metadata.impersonatedBy` (`via <admin email>` in the Audit Drawer), suspended accounts are blocked from minting Passkey sessions, and single/bulk user mutations run inside `db.transaction(...)` rejecting any change that would leave 0 active admins (`409 Conflict`).
- **Production Safety:** When `NODE_ENV=production` and `DEMO_MODE` is not `"true"`, demo credentials are never passed to the client or rendered on `/sign-in`, and `src/db/seed.ts` / `scripts/reset-db.mjs` refuse to run without an explicit `--allow-production-seed` flag (or `ALLOW_PRODUCTION_SEED=true`).
- **Pluggable Transactional Email (`src/lib/email.ts`):** Select `"console"` (default in dev), `"smtp"` (`nodemailer`), or `"resend"` via `EMAIL_PROVIDER`. Powers password resets, optional email verification (`REQUIRE_EMAIL_VERIFICATION="true"`), and invite-only user onboarding (admins send single-use set-password links instead of handling user passwords).
- **CSV Formula Injection & SQL `LIKE` Protection** tested in Vitest (`src/lib/__tests__/`).
- **Native SQLite + PostgreSQL Support & Production Packaging:** Auto-switches between local SQLite (`file:...`) and PostgreSQL (`postgres(ql)://...`) from `DATABASE_URL` with matching Drizzle schemas and dialect-aware `LIKE`/`ILIKE` escaping. See [docs/postgresql.md](docs/postgresql.md) and [docs/deploy.md](docs/deploy.md) (multi-stage non-root `Dockerfile`, `docker-compose.yml`, Vercel + Neon, and production security checklist).

---

## AI-Ready Development

This repository includes lean, vendor-neutral agent instructions and project-specific skills — automatically verified in CI with [SkillGuard](https://github.com/duc99nd/skillguard):

- [`AGENTS.md`](AGENTS.md) — Single source of truth for stack, directory map, 5 non-negotiable security invariants, and verification commands.
- [`CLAUDE.md`](CLAUDE.md) — Lightweight Claude Code entry point importing `@AGENTS.md`.
- `.agents/skills/`:
  - [`add-admin-module`](.agents/skills/add-admin-module/SKILL.md) — End-to-end recipe for shipping new RBAC-protected modules.
  - [`security-auth-review`](.agents/skills/security-auth-review/SKILL.md) — Security audit checklist for auth, sessions, redirects, and exports.
  - [`industrial-ui-polish`](.agents/skills/industrial-ui-polish/SKILL.md) — UI craft & WCAG 2.2 AA checklist aligned with [`DESIGN.md`](DESIGN.md).

---

## Scripts

```bash
npm run dev            # Auto-bootstrap SQLite + start Next.js 16 Turbopack
npm run lint           # ESLint (--max-warnings 0)
npm run typecheck      # Strict TypeScript check
npm run format:check   # Prettier + Tailwind class sorting check
npm run test           # Vitest unit & security test suite
npm run build          # Production build
npm run test:e2e       # Playwright smoke E2E suite
npm run db:reset       # Reset and re-seed local SQLite database
```

---

## Sponsor & License

If **shadcn-better-admin** saves your team days of auth, RBAC, and audit plumbing, please consider starring the repository or sponsoring ongoing maintenance:

- **GitHub Sponsors:** [https://github.com/sponsors/duc99nd](https://github.com/sponsors/duc99nd)
- **License:** [MIT](LICENSE) © 2026 Trinh Van Duc ([@duc99nd](https://github.com/duc99nd))
