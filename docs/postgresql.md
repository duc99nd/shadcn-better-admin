# Migrating from SQLite to PostgreSQL

**shadcn-better-admin** defaults to a local SQLite file (`file:./data/app.db` via `@libsql/client`) so anyone can clone and launch the console in two commands. All queries use standard Drizzle ORM builders, making the move to PostgreSQL (self-hosted, Neon, Supabase, or RDS) straightforward.

---

## 1. Install PostgreSQL Driver

```bash
npm install pg
npm install -D @types/pg
```

Update `.env` (or your hosting provider's environment variables):

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require"
BETTER_AUTH_SECRET="<openssl rand -base64 32>"
BETTER_AUTH_URL="https://admin.your-domain.com"
DEMO_MODE="false"
```

---

## 2. Convert `src/db/schema.ts` to `drizzle-orm/pg-core`

Replace SQLite table builders with their PostgreSQL equivalents:

| SQLite (`drizzle-orm/sqlite-core`)         | PostgreSQL (`drizzle-orm/pg-core`)                       |
| ------------------------------------------ | -------------------------------------------------------- |
| `sqliteTable(...)`                         | `pgTable(...)`                                           |
| `text("...")`                              | `text("...")`                                            |
| `integer("...", { mode: "boolean" })`      | `boolean("...")`                                         |
| `integer("...", { mode: "timestamp_ms" })` | `timestamp("...", { mode: "date", withTimezone: true })` |
| `integer("...")`                           | `integer("...")`                                         |

> Tip: You can also regenerate the Better Auth core tables for PostgreSQL at any time with:
> `npx @better-auth/cli generate --config src/lib/auth.ts --output src/db/schema.ts`
> and keep the `auditLog` and `userPreference` tables alongside them.

---

## 3. Swap Drizzle Client, Config, and Better Auth Adapter

### `drizzle.config.ts`

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
```

### `src/db/index.ts`

```ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

export const db = drizzle(pool, { schema });
export { schema };
```

### `src/lib/auth.ts`

Change the adapter provider from `"sqlite"` to `"pg"`:

```ts
database: drizzleAdapter(db, {
  provider: "pg",
  schema,
}),
```

### `src/lib/sql-utils.ts`

For case-insensitive search in PostgreSQL, change `LIKE` to `ILIKE`:

```ts
export function sqlLikeContains(column: AnyPgColumn, rawTerm: string): SQL {
  const escaped = escapeLikePattern(rawTerm);
  return sql`${column} ILIKE ${`%${escaped}%`} ESCAPE '\\'`;
}
```

---

## 4. Push Schema & Verify

```bash
npm run db:push
npm run db:seed   # optional for staging; skip in production
npm run build
```

For multi-instance production deployments (such as Vercel Fluid Compute or Kubernetes), consider pairing PostgreSQL with Redis via Better Auth's `secondaryStorage` for shared rate-limit counters.
