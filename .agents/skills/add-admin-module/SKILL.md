---
name: add-admin-module
description: Step-by-step workflow for adding a new CRUD or governance module to shadcn-better-admin with Drizzle, RBAC, audit logging, URL-synced filters, and tests.
---

# Add an Admin Module

Follow this sequence whenever adding a new dashboard resource (for example, API Keys, Teams, Webhooks, or Feature Flags).

## 1. Schema & Seed (`src/db/`)

1. Define the table in `src/db/schema.ts` using portable column types (`text`, `integer` timestamps/booleans) and explicit indexes on foreign keys, status, and `createdAt`.
2. Export `$inferSelect` types and mirror any schema changes in `docs/postgresql.md` notes if new extensions or types are introduced.
3. Add deterministic, idempotent seed records (`onConflictDoNothing()`) in `src/db/seed.ts` so `npm run db:reset` produces realistic demo state.

## 2. Permissions & Audit Catalog (`src/lib/`)

1. Add resource permission statements to `statement` and assign them across `adminRole`, `editorRole`, and `viewerRole` in `src/lib/permissions.ts`.
2. Add client-safe action names and metadata (`label`, `category`, `severity`) to `AUDIT_ACTIONS` and `AUDIT_ACTION_META` in `src/lib/audit-constants.ts`.

## 3. API Routes (`src/app/api/<module>/`)

1. Protect every `GET` handler with `requireActiveSession()` (or `requireAdminSession()` when restricted).
2. Protect every `POST`, `PATCH`, `PUT`, and `DELETE` handler with `verifySameOrigin(request)` FIRST, followed by `requireAdminSession()` or the matching RBAC guard.
3. Validate query strings and JSON payloads with Zod schemas; return `400` with flattened errors on invalid input.
4. Use `sqlLikeContains()` from `src/lib/sql-utils.ts` for all text search filters.
5. Wrap multi-table mutations in `db.transaction(...)` and call `recordAuditLog()` on every successful mutation.
6. If the module supports CSV export, implement a dedicated `/export` route using `toCsv()` from `src/lib/csv.ts` and enforce role-based field redaction on the server.

## 4. UI & Shell Wiring (`src/components/` & `src/app/dashboard/`)

1. Build a thin Server Component page in `src/app/dashboard/<module>/page.tsx` that resolves permissions from `getServerSession()` and wraps client views using `nuqs` in `<React.Suspense>`.
2. Sync search, filter, sort, and pagination state to URL params with `nuqs` (`useQueryStates`) and guard client fetches with `AbortController`.
3. Require `<AlertDialog>` confirmation for destructive or bulk mutations.
4. Register the new route in `NAV_GROUPS` and `ROUTE_BREADCRUMBS` inside `src/lib/navigation.ts` so Sidebar, Topbar Breadcrumbs, and the `Cmd+K` Command Palette stay synchronized.

## 5. Verification

1. Add unit tests in `src/lib/__tests__/` for new permission helpers, validators, or serializers.
2. Extend `e2e/smoke.spec.ts` to cover navigation, filtering, and at least one mutation.
3. Run `npm run format && npm run lint && npm run typecheck && npm run test && npm run build`.
