# Changelog

All notable changes to **shadcn-better-admin** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
