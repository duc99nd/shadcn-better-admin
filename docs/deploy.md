# Production Deployment Guide

This guide covers deploying **shadcn-better-admin** with **Docker / Docker Compose** or **Vercel + Neon (PostgreSQL)**, followed by a mandatory production security checklist.

---

## Option 1: Docker Compose (App + PostgreSQL)

The repository includes a multi-stage, non-root `Dockerfile` (`output: "standalone"`, `nextjs:nodejs` UID `1001`) and a `docker-compose.yml` stack with PostgreSQL 16 and an automatic `migrate` step (`drizzle-kit push --force`).

### 1. Create a production `.env` file

```bash
cat <<'EOF' > .env
POSTGRES_USER=postgres
POSTGRES_PASSWORD=replace-with-strong-db-password
POSTGRES_DB=shadcn_better_admin
BETTER_AUTH_SECRET=$(openssl rand -base64 32)
BETTER_AUTH_URL=https://admin.your-domain.com
TRUST_PROXY=true
RATE_LIMIT_STORAGE=database
ENABLE_HIBP_CHECK=true
DEMO_MODE=false
EMAIL_PROVIDER=resend
EMAIL_FROM="Ops Console <no-reply@your-domain.com>"
REQUIRE_EMAIL_VERIFICATION=true
RESEND_API_KEY=re_your_api_key
EOF
```

### 2. Build and launch

```bash
docker compose up -d --build
```

Startup sequence:

1. `postgres` boots PostgreSQL 16 and passes its `pg_isready` health check.
2. `migrate` pushes the Drizzle PostgreSQL schema (`src/db/schema.pg.ts`) and exits cleanly.
3. `app` starts the minimal standalone Next.js server as non-root user `nextjs` on port `3000`, monitored via `GET /api/health` (verifies database readiness and returns `200` / `503` with `Cache-Control: no-store`).

### 3. Optional: Single-container build

```bash
docker build -t shadcn-better-admin:latest .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL="postgresql://user:pass@host:5432/db?sslmode=require" \
  -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" \
  -e BETTER_AUTH_URL="https://admin.your-domain.com" \
  -e TRUST_PROXY="true" \
  -e DEMO_MODE="false" \
  -e EMAIL_PROVIDER="smtp" \
  -e SMTP_HOST="smtp.example.com" \
  -e SMTP_PORT="587" \
  -e SMTP_USER="apikey" \
  -e SMTP_PASS="secret" \
  shadcn-better-admin:latest
```

Place Nginx, Caddy, or Cloudflare in front of port `3000` for TLS termination and set `TRUST_PROXY="true"` only when that proxy overwrites `X-Forwarded-For`, `X-Forwarded-Host`, and `X-Forwarded-Proto`.

---

## Option 2: Vercel + Neon (PostgreSQL)

### 1. Provision PostgreSQL on Neon

1. Create a Neon project and copy your **pooled** connection string (`?sslmode=require`) for runtime queries and your **direct** connection string for schema pushes.
2. Push the Drizzle schema once from your machine or CI pipeline:

```bash
DATABASE_URL="postgresql://USER:PASS@DIRECT_HOST/neondb?sslmode=require" npm run db:push
```

### 2. Configure Vercel Environment Variables

In **Vercel Project Settings -> Environment Variables** (Production):

| Variable                                              | Example Value                                                     | Required    |
| ----------------------------------------------------- | ----------------------------------------------------------------- | ----------- |
| `DATABASE_URL`                                        | `postgresql://...@ep-...pooler.neon.tech/neondb?sslmode=require`  | Yes         |
| `BETTER_AUTH_SECRET`                                  | Output of `openssl rand -base64 32`                               | Yes         |
| `BETTER_AUTH_URL`                                     | `https://admin.your-domain.com`                                   | Yes         |
| `TRUST_PROXY`                                         | `true` (Vercel overwrites `X-Forwarded-*` headers)                | Yes         |
| `RATE_LIMIT_STORAGE`                                  | `database` (shares rate-limit buckets across serverless/replicas) | Recommended |
| `ENABLE_HIBP_CHECK`                                   | `true` (k-anonymity Have I Been Pwned password check)             | Recommended |
| `PASSKEY_RP_ID`                                       | `your-domain.com` (optional; defaults to `BETTER_AUTH_URL` host)  | Optional    |
| `DEMO_MODE`                                           | `false`                                                           | Yes         |
| `EMAIL_PROVIDER`                                      | `resend` or `smtp`                                                | Yes         |
| `EMAIL_FROM`                                          | `Admin Console <no-reply@your-domain.com>`                        | Yes         |
| `REQUIRE_EMAIL_VERIFICATION`                          | `true`                                                            | Recommended |
| `RESEND_API_KEY`                                      | `re_...` (when `EMAIL_PROVIDER=resend`)                           | Conditional |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | SMTP server credentials (when `EMAIL_PROVIDER=smtp`)              | Conditional |

> **Serverless pool tip:** Set `DATABASE_POOL_MAX=5` on Vercel Functions to avoid exhausting Neon connection limits across concurrent invocations.

### 3. Deploy

Connect the GitHub repository to Vercel (or run `vercel --prod`). Vercel detects Next.js 16 automatically and builds the application without needing Docker.

---

## Production Security Checklist

Complete every item before granting production access:

- [ ] **Strong `BETTER_AUTH_SECRET`:** Generate a unique 32+ byte random string (`openssl rand -base64 32`). Never reuse the local dev fallback secret.
- [ ] **Exact `BETTER_AUTH_URL`:** Set to your canonical HTTPS origin (`https://admin.your-domain.com`, no trailing slash). Used for same-origin CSRF checks, OAuth callbacks, and password/invite links.
- [ ] **`TRUST_PROXY` configured accurately:**
  - Set `TRUST_PROXY="true"` when deployed behind Vercel, Cloudflare, AWS ALB, Nginx, or Caddy that overwrites `X-Forwarded-*`.
  - Leave `TRUST_PROXY="false"` if Node.js is exposed directly without a trusted proxy.
  - Note: in production, the server logs a startup warning if `TRUST_PROXY` is unset because client IPs cannot be resolved for per-client rate limiting or audit logs.
- [ ] **`DEMO_MODE="false"`:** Ensures demo admin credentials are never passed to the client or rendered on `/sign-in`. Do not run `npm run db:seed` in production (`src/db/seed.ts` refuses to run under `NODE_ENV=production` by default).
- [ ] **Real transactional email configured:** Switch `EMAIL_PROVIDER` from `"console"` to `"resend"` or `"smtp"`, verify your SPF/DKIM/DMARC domain records, and test both password reset and user invitation flows.
- [ ] **Email verification enabled (recommended):** Set `REQUIRE_EMAIL_VERIFICATION="true"` if public `/sign-up` is enabled.
- [ ] **Bootstrap the first real admin:** Register your real administrator account, promote it directly in PostgreSQL (`UPDATE "user" SET role = 'admin', email_verified = true WHERE email = 'you@your-domain.com';`), and enable TOTP 2FA + store backup codes immediately.
- [ ] **Multi-replica rate limiting:** Set `RATE_LIMIT_STORAGE="database"` so Better Auth shares rate-limit buckets across all instances via the `rate_limit` table (the default `"memory"` storage is scoped per Node.js process).
- [ ] **Breached-password check (recommended):** Set `ENABLE_HIBP_CHECK="true"` to screen new, reset, and updated passwords against Have I Been Pwned using k-anonymity (only a 5-character SHA-1 prefix is sent).
- [ ] **Verify security headers over HTTPS:** Confirm responses include `Strict-Transport-Security`, per-request nonce `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
