# Changelog

All notable changes to **shadcn-better-admin** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-20

### Added

- **Passkeys / WebAuthn (`@better-auth/passkey`):**
  - Dual-dialect `passkey` Drizzle table (`src/db/schema.sqlite.ts` and `src/db/schema.pg.ts`), server plugin (`passkey()`), and client plugin (`passkeyClient()`).
  - Passwordless **"Sign in with Passkey"** flow on `/sign-in` (auto-detected via `PublicKeyCredential`) and **"Passkeys & Security Keys"** management card in `/dashboard/settings/security` (register with custom label, list synced/device badges, delete with `AlertDialog`).
  - Security controls: suspended users are blocked from minting sessions via Passkey (`afterVerification`), passkey mutations return `403` while impersonating, `/passkey/verify-authentication` is explicitly rate-limited (`10/60s`), and registration/sign-in/removal emit automatic audit events (`security.passkey_added`, `auth.passkey_sign_in`, `security.passkey_removed`).
- **Scoped Hashed API Keys (`/dashboard/settings/api-keys`):**
  - Zero-dependency `sba_`-prefixed Bearer tokens stored strictly as SHA-256 digests (`api_key` table) and verified with `crypto.timingSafeEqual`.
  - Copy-once key reveal dialog, configurable scopes (`projects:read`, `projects:write`), expiration presets (`30d`, `90d`, `365d`, `never`), active-key cap (25/user), RBAC owner role ceiling, and immediate revocation with `AlertDialog`.
  - Machine-to-machine `Authorization: Bearer sba_...` authentication on `GET /api/projects` and `POST /api/projects` with `lastUsedAt` tracking and audit attribution (`apiKeyId` + `apiKeyPrefix`).
  - Admin visibility and emergency key revocation on `/dashboard/users/[id]` (`DELETE /api/users/[id]/api-keys/[keyId]`, audit event `api_key.revoked_by_admin`), plus impersonation `403` isolation on `/api/security/api-keys/**`.
- **Database-Backed Distributed Rate Limiting & Optional HIBP Check:**
  - Dual-dialect `rate_limit` table (`bigint` ms timestamp on PostgreSQL) toggled via `RATE_LIMIT_STORAGE="database"` for multi-replica deployments (`memory` default in dev; CI verifies both SQLite `memory` and PostgreSQL 16 `database`).
  - Opt-in Have I Been Pwned k-anonymity breached-password screening via `ENABLE_HIBP_CHECK="true"` using Better Auth's built-in `haveIBeenPwned()` plugin.
- **Tests & Documentation:**
  - Added `src/lib/__tests__/api-keys.test.ts` (real in-memory SQLite Drizzle coverage for hashing, `timingSafeEqual`, scopes, RBAC ceiling, expiry, revocation, and banned owners), expanded `security.test.ts` and `core.test.ts`, and added Playwright E2E coverage for API keys (cookieless Bearer + admin revocation + impersonation lock) and real WebAuthn Passkeys via Chromium CDP Virtual Authenticator.
  - Updated `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml`, `AGENTS.md`, `README.md`, and `docs/deploy.md`.

## [0.1.1] - 2026-12-20

### Added

- **Pluggable Transactional Email (`src/lib/email.ts`):** Unified `sendEmail()` interface supporting `console` (default in development with optional `EMAIL_CAPTURE_FILE` for E2E), `smtp` (`nodemailer`), and `resend` (REST API) via `EMAIL_PROVIDER`, with HTML-escaped `DESIGN.md` templates and CRLF/URL validation.
- **Invite-Only User Provisioning & Email Verification:** Admins invite users via single-use 24-hour password setup links (never handling user passwords); optional `REQUIRE_EMAIL_VERIFICATION="true"` flow with resend UX on `/sign-in` and `/sign-up`.
- **Admin User Detail & Recovery Page (`/dashboard/users/[id]`):** Admin-only account view with active session inspection, single/bulk session revocation, **Force Password Reset** (revokes all sessions, invalidates credential hash, emails 1-hour recovery link), **Lost-Device 2FA Removal** (`AlertDialog` + `critical` audit event), and user-scoped audit history.
- **Reference CRUD Module — Projects (`/dashboard/projects`):** Copyable end-to-end blueprint featuring Drizzle schema + seed data, RBAC (`viewer` read, `editor` create/edit, `admin` delete), `nuqs` URL-synced filters/sort/pagination, inline Zod validation, `AlertDialog` delete confirmation, CSV export, and updated `.agents/skills/add-admin-module/SKILL.md`.
- **Native Dual-Dialect SQLite & PostgreSQL Support:** Automatic dialect detection from `DATABASE_URL` (`file:...` vs `postgres(ql)://...`), mirrored `src/db/schema.sqlite.ts` and `src/db/schema.pg.ts`, portable `sqlLikeContains` (`LIKE` / `ILIKE` with `ESCAPE '\'`), PostgreSQL-capable `db:reset`/`bootstrap`, and a GitHub Actions SQLite + PostgreSQL 16 E2E matrix.
- **Production Deployment & Readiness Packaging:** Multi-stage non-root `Dockerfile` (`output: "standalone"`), `docker-compose.yml` (`postgres` + `migrate` + `app`), `GET /api/health` database readiness endpoint wired into Docker `HEALTHCHECK`, `scripts/start-standalone.mjs` runner, and `docs/deploy.md` (Docker, Vercel + Neon, production checklist).

### Changed

- Updated `scripts/capture-screenshots.mjs` and `README.md` with new Projects and Admin User Detail screenshots.
- Grouped minor/patch updates in `.github/dependabot.yml` and pinned Node 22 / TypeScript 5 / TanStack Table 8 majors to avoid noisy breaking PRs.

### Fixed

- Warn at production startup when `TRUST_PROXY` is unset so deployers behind reverse proxies configure client IP resolution for rate limits and audit logs.
- Dropped `preload` from the default `Strict-Transport-Security` header so each deployer opts in explicitly.

## [0.1.0] - 2026-12-19

### Added

- **Authentication & 2FA (Better Auth v1.7):** Real email/password sign-in, sign-up, password reset flow, conditional GitHub/Google OAuth support, TOTP authenticator setup with QR provisioning + 6-slot `input-otp` verification, and 8 single-use downloadable backup codes.
- **Admin Shell & Design System (`DESIGN.md`):** Industrial Precision Zinc + Signal Blue palette (WCAG 2.2 AA across Light and Dark modes), collapsible cookie-persisted sidebar, mobile drawer, dynamic breadcrumbs, `Cmd+K` / `Ctrl+K` Command Palette, and per-user `comfortable` / `compact` interface density.
- **Five Database-Backed Dashboard Screens:**
  - `/dashboard` — Real SQLite KPIs with 7-day deltas, Recharts 14-day activity and RBAC/2FA coverage charts, recent security events, and quick actions.
  - `/dashboard/users` — Server-side TanStack Table v8 directory with `nuqs` URL-synced filters, sorting, pagination, user provisioning, role updates (`admin`, `editor`, `viewer`), session-revoking bans, bulk actions with `AlertDialog` confirmations, Admin Impersonation ("View as User"), and formula-safe CSV export.
  - `/dashboard/audit-logs` — Automatic audit trail for auth, 2FA, RBAC, impersonation, and session events with URL-synced filtering, slide-over JSON detail drawer (`via <admin email>` attribution), viewer redaction, and role-safe CSV export.
  - `/dashboard/settings/security` — TOTP 2FA management, backup code regeneration, password changes, and active session revocation without exposing raw session tokens.
  - `/dashboard/settings/profile` — Display name and strict `https://` avatar updates, theme switcher, and persistent display density.
- **Security Hardening:**
  - Authoritative database sessions (`cookieCache: false`), atomic last-admin protection (`409 Conflict`) inside `db.transaction(...)`, admins blocked from impersonating other admins (`allowImpersonatingAdmins: false`), `403` security lock on password/2FA/email/session endpoints while impersonating, and centralized `metadata.impersonatedBy` audit attribution.
  - Same-origin CSRF guard (`verifySameOrigin`) respecting `TRUST_PROXY=true`, explicit Better Auth `rateLimit` with tight custom rules on sensitive auth endpoints, SQL `LIKE` wildcard escaping, CSV formula-injection neutralization, strict production `DEMO_MODE` & seed guards, production HSTS, and per-request CSP nonces in `src/proxy.ts`.
- **Zero-Config Quickstart & PostgreSQL Migration Guide:** Two-command local SQLite setup (`npm install && npm run dev`) with deterministic demo seed plus `docs/postgresql.md` for PostgreSQL / Neon / Supabase deployments.
- **AI-Ready & OSS Tooling:** `AGENTS.md`, `CLAUDE.md`, three project-specific skills in `.agents/skills/`, Vitest security & unit suite, Playwright smoke & security E2E suite, GitHub Actions CI (`quality`, `e2e`, `skillguard`), Dependabot, and MIT license.
