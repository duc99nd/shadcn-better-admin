---
name: security-auth-review
description: Security audit checklist for reviewing Better Auth configuration, RBAC boundaries, CSRF origin checks, session invalidation, redirects, exports, and audit logging.
---

# Security & Auth Review Checklist

Use this checklist before merging changes to authentication, API routes, database queries, or exports.

## 1. Authentication & Session Lifecycle

- [ ] `session.cookieCache.enabled` remains `false` in `src/lib/auth.ts` so bans, role downgrades, and session revocations take immediate effect.
- [ ] Every protected Server Component checks `getServerSession()` (and rejects `banned` users in `src/app/dashboard/layout.tsx`).
- [ ] Every custom API route calls `requireActiveSession()` or `requireAdminSession()` from `src/lib/auth-guard.ts`.
- [ ] Banning a user immediately deletes all active rows for that `userId` in `session`.
- [ ] Raw session `token` values are never returned to client components or persisted in `audit_log`.
- [ ] Password reset URLs are never printed to logs when `NODE_ENV === "production"`.

## 2. CSRF, Redirects & External URLs

- [ ] Every custom `POST`, `PATCH`, `PUT`, and `DELETE` route calls `verifySameOrigin(request)` before processing input, and `X-Forwarded-*` headers are only trusted when `TRUST_PROXY="true"`.
- [ ] Post-login and 2FA redirects sanitize `callbackUrl` via `getSafeCallbackUrl()` (`src/lib/redirect.ts`), rejecting `//`, `/\`, backslashes, control characters, and external origins.
- [ ] User-supplied URLs (such as profile avatars) strictly enforce `https:` and reject `http:`, `javascript:`, and `data:` schemes.
- [ ] `next.config.ts` preserves `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and production `Strict-Transport-Security`; `src/proxy.ts` issues a per-request CSP nonce.

## 3. RBAC, Impersonation & Data Exposure

- [ ] Admins cannot ban themselves, demote themselves below `admin`, impersonate banned accounts, or impersonate other admins (`allowImpersonatingAdmins: false`).
- [ ] Single-user and bulk role/ban mutations execute inside `db.transaction(...)` and invoke `assertAdminsRemain(tx, ...)` (`409 Conflict` if 0 active admins would remain).
- [ ] While impersonating, security-sensitive mutations (password, 2FA, email, session revocation) are blocked with `403`, UI controls are disabled with explanatory tooltips, and every custom API route records audit events via `guard.recordAudit(...)` so `metadata.impersonatedBy` is attributed centrally.
- [ ] `viewer` users cannot perform user mutations, cannot view raw IP/User-Agent/metadata in Overview or Audit Logs, cannot search by redacted IP addresses, and cannot export redacted columns via `/api/audit-logs/export`.
- [ ] When `NODE_ENV=production` and `DEMO_MODE !== "true"`, no demo credentials are rendered or shipped in client bundles, and `src/db/seed.ts` refuses to run without an explicit override flag.

## 4. Query & Export Injection Defenses

- [ ] All SQL `LIKE` searches route through `sqlLikeContains()` (`src/lib/sql-utils.ts`) to escape `%`, `_`, and `\`.
- [ ] All CSV exports route through `toCsv()` (`src/lib/csv.ts`) to neutralize leading `=`, `+`, `-`, `@`, `\t`, and `\r` formula payloads.
- [ ] Multi-table creates use `db.transaction(...)` and map unique constraint violations to `409 Conflict`.
- [ ] No real credentials or production secrets exist in tracked files (only clearly marked placeholders in `.env.example` and demo seed credentials gated behind `DEMO_MODE=true`).
