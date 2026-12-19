# PostgreSQL Setup (Local, Docker, Neon & Supabase)

**shadcn-better-admin** ships with **native dual-dialect support** for both SQLite (default for 2-command local quickstart) and PostgreSQL — automatically selected by `DATABASE_URL`:

| `DATABASE_URL` prefix              | Dialect    | Schema                    | Driver                 | Text search            |
| ---------------------------------- | ---------- | ------------------------- | ---------------------- | ---------------------- |
| `file:...` / `libsql://` (default) | SQLite     | `src/db/schema.sqlite.ts` | `@libsql/client`       | `LIKE ... ESCAPE '\'`  |
| `postgres://` / `postgresql://`    | PostgreSQL | `src/db/schema.pg.ts`     | `pg` (`node-postgres`) | `ILIKE ... ESCAPE '\'` |

No code edits are required to switch between SQLite and PostgreSQL.

---

## 1. Configure `DATABASE_URL`

Point `DATABASE_URL` to your PostgreSQL instance in `.env` (or your hosting provider's environment variables):

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/shadcn_better_admin"
BETTER_AUTH_SECRET="<openssl rand -base64 32>"
BETTER_AUTH_URL="https://admin.your-domain.com"
TRUST_PROXY="true"
DEMO_MODE="false"
EMAIL_PROVIDER="resend"
RESEND_API_KEY="re_..."
```

For managed cloud providers (Neon, Supabase, RDS), append `?sslmode=require` (or use the provider's pooled connection string for runtime and direct connection string for `drizzle-kit push`).

---

## 2. Local PostgreSQL via Docker Compose

Start a local PostgreSQL 16 database immediately:

```bash
docker compose up -d postgres
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/shadcn_better_admin" npm run db:push
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/shadcn_better_admin" npm run db:seed
```

To wipe and re-seed a development PostgreSQL database at any time:

```bash
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/shadcn_better_admin" npm run db:reset
```

> **Production guard:** Both `src/db/seed.ts` and `scripts/reset-db.mjs` refuse to run when `NODE_ENV=production` unless you explicitly pass `--allow-production-seed` (or `ALLOW_PRODUCTION_SEED=true`).

---

## 3. How Dual-Dialect Switching Works

1. **`src/db/dialect.ts`** detects `pg` vs `sqlite` from `DATABASE_URL`.
2. **`src/db/schema.sqlite.ts`** and **`src/db/schema.pg.ts`** define matching tables, foreign keys, and indexes using `drizzle-orm/sqlite-core` and `drizzle-orm/pg-core` (with `timestamp(..., { withTimezone: true })` and native `boolean` on PostgreSQL).
3. **`src/db/index.ts`** instantiates either `@libsql/client` or a `pg.Pool` (configurable via `DATABASE_POOL_MAX`, default `10`).
4. **`src/lib/auth.ts`** passes `provider: dbDialect` to Better Auth's `drizzleAdapter`.
5. **`src/lib/sql-utils.ts`** emits `ILIKE ... ESCAPE '\'` on PostgreSQL and `LIKE ... ESCAPE '\'` on SQLite so search filtering is case-insensitive and wildcard-safe on both engines.
6. **`drizzle.config.ts`** automatically points `drizzle-kit` at the matching dialect and schema file.

---

## 4. Production Notes

- Run `npm run db:push` (or generate versioned migrations with `npx drizzle-kit generate`) during your release pipeline before starting the new server.
- For multi-replica production deployments (Vercel Fluid Compute, Kubernetes, ECS), remember that Better Auth's default `rateLimit.storage: "memory"` tracks limits per instance — configure Redis `secondaryStorage` or `storage: "database"` if you run multiple replicas.
- See [docs/deploy.md](deploy.md) for full Docker and Vercel + Neon deployment checklists.
