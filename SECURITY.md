# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `0.1.x` | Yes       |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report vulnerabilities privately through one of the following channels:

1. **GitHub Security Advisories (preferred):** Open a private security advisory under the repository's **Security → Advisories** tab.
2. **Email:** Send details to `contact@kitlocal.dev` with a description of the issue, reproduction steps, and affected files.

We aim to acknowledge reports within **48 hours** and provide a remediation timeline after triage.

## Built-in Security Controls

**shadcn-better-admin** ships with production security defaults enabled out of the box:

- **Authoritative server-side sessions:** Better Auth `session.cookieCache` is disabled so bans, role downgrades, and session revocations take effect immediately on the next request.
- **Defense-in-depth route protection:** Next.js 16 `src/proxy.ts` enforces cookie presence on `/dashboard/**`, while `src/app/dashboard/layout.tsx` and `requireActiveSession()` / `requireAdminSession()` verify database sessions and reject suspended accounts.
- **Same-origin CSRF & Proxy Trust:** Every custom mutating API route (`POST`, `PATCH`, `DELETE`) enforces `verifySameOrigin(request)` against the request URL and `BETTER_AUTH_URL`. Forwarded headers (`X-Forwarded-Host`, `X-Forwarded-Proto`, `X-Forwarded-For`) are ignored unless `TRUST_PROXY="true"` is explicitly set.
- **Rate Limiting:** Better Auth `rateLimit` is explicitly enabled with tightened windows on sign-in, 2FA verification, and password reset endpoints. Default memory storage is scoped per instance; use Redis or database storage for multi-instance production deployments.
- **Two-factor authentication:** Built-in Better Auth TOTP (`input-otp` 6-slot verification), scannable QR provisioning, single-use backup codes, and lockout support.
- **RBAC, Impersonation Isolation & Audit Governance:** Three-role access control (`admin`, `editor`, `viewer`), atomic last-admin protection (`409 Conflict` inside `db.transaction`), admins blocked from impersonating other admins, `403` lock on password/2FA/email/session mutations during impersonation, centralized `metadata.impersonatedBy` attribution across all API audit logs, and strict viewer redaction on sensitive audit fields (`ipAddress`, `userAgent`, `metadata`).
- **Injection, CSP & Redirect Defenses:** Parameterized Drizzle queries with `ESCAPE '\\'` SQL `LIKE` wildcard escaping (`src/lib/sql-utils.ts`), CSV formula-injection neutralization (`src/lib/csv.ts`), same-origin `callbackUrl` sanitization (`src/lib/redirect.ts`), strict `https://` avatar URL validation, per-request CSP nonces in `src/proxy.ts`, and HTTP security headers (`Strict-Transport-Security` in production, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`).
- **Production Hardening Reminder:** When `NODE_ENV=production` and `DEMO_MODE` is not `"true"`, demo credentials are never exposed and demo seeding is refused unless explicitly overridden. Before deploying publicly, generate a 32+ byte random `BETTER_AUTH_SECRET` and configure PostgreSQL (see [docs/postgresql.md](docs/postgresql.md)).
