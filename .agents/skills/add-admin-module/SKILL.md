---
name: add-admin-module
description: Step-by-step workflow for adding a new CRUD or governance module to shadcn-better-admin with Drizzle, RBAC, audit logging, URL-synced filters, and tests.
---

# Add an Admin Module

Use the built-in **Projects** module as the canonical copyable reference implementation whenever adding a new dashboard resource (for example, API Keys, Teams, Webhooks, or Feature Flags).

## Reference Files (Projects Blueprint)

| Layer                | Canonical Example                                                                                                                       |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Schema & Seed        | `project` table in `src/db/schema.ts` + deterministic seed in `src/db/seed.ts`                                                          |
| Permissions          | `project` statements & `canCreateProjects` / `canEditProjects` / `canDeleteProjects` in `src/lib/permissions.ts`                        |
| Audit Actions        | `project.created` / `project.updated` / `project.deleted` in `src/lib/audit-constants.ts`                                               |
| Client-Safe Domain   | `src/lib/projects.ts` (Zod schemas, status metadata, `diffProjectFields`, `toFieldErrors`)                                              |
| Server Query Helpers | `src/lib/projects-query.ts` (portable Drizzle `buildProjectWhere`, `buildProjectOrderBy`, `serializeProject`)                           |
| API Routes           | `src/app/api/projects/route.ts`, `src/app/api/projects/[id]/route.ts`, `src/app/api/projects/export/route.ts`                           |
| UI & Page            | `src/components/projects/projects-table-view.tsx`, `src/components/projects/project-dialogs.tsx`, `src/app/dashboard/projects/page.tsx` |
| Shell & Nav          | `/dashboard/projects` entry in `NAV_GROUPS` & `ROUTE_BREADCRUMBS` (`src/lib/navigation.ts`)                                             |

## 1. Schema & Seed (`src/db/`)

1. Define the table in both SQLite and PostgreSQL schema definitions using portable column types (`text`, timestamps, booleans) and explicit indexes on foreign keys, status, and `createdAt` (see `project`).
2. Export `$inferSelect` types from `src/db/schema.ts`.
3. Add deterministic, idempotent seed records (`onConflictDoNothing()`) in `src/db/seed.ts` so `npm run db:reset` produces realistic demo state on both SQLite and PostgreSQL.

## 2. Domain, Permissions & Audit Catalog (`src/lib/`)

1. Create a client-safe domain file like `src/lib/projects.ts` (no `@/db` or `node:*` imports) containing constants, Zod schemas, diff helpers, and TypeScript row types.
2. Create a server-only query helper like `src/lib/projects-query.ts` so list and CSV export endpoints share identical filtering (`sqlLikeContains`) and deterministic sorting (tie-breaking on `id`).
3. Add resource permission statements to `statement`, assign them across `adminRole`, `editorRole`, and `viewerRole`, and export focused helpers in `src/lib/permissions.ts`.
4. Add action names and metadata (`label`, `category`, `severity`) to `AUDIT_ACTIONS` and `AUDIT_ACTION_META` in `src/lib/audit-constants.ts`.

## 3. API Routes (`src/app/api/<module>/`)

Copy the pattern in `src/app/api/projects/`:

1. Protect every `GET` handler with `requireActiveSession()` (or `requireAdminSession()` when restricted).
2. Protect every `POST`, `PATCH`, `PUT`, and `DELETE` handler with `verifySameOrigin(request)` FIRST, followed by `requireActiveSession()` + explicit RBAC helper check (or `requireAdminSession()`).
3. Validate query strings and JSON payloads with Zod schemas; return `400` with flattened errors on invalid input.
4. Use `sqlLikeContains()` from `src/lib/sql-utils.ts` for all text search filters so wildcards are escaped on both SQLite and PostgreSQL.
5. Wrap multi-table mutations in `db.transaction(...)` and call `guard.recordAudit(request, ...)` on every successful mutation (ensures automatic `metadata.impersonatedBy` attribution).
6. For CSV export, implement `/api/<module>/export/route.ts` using `toCsv()` from `src/lib/csv.ts` (formula-injection safe) and enforce role-based field redaction on the server.

## 4. UI & Shell Wiring (`src/components/` & `src/app/dashboard/`)

Copy the pattern in `src/components/projects/` and `src/app/dashboard/projects/page.tsx`:

1. Build a thin Server Component page in `src/app/dashboard/<module>/page.tsx` that resolves permission booleans from `getServerSession()` and wraps the client table in `<React.Suspense>`.
2. Sync search, filter, sort, and pagination state to URL params with `nuqs` (`useQueryStates`) and guard client fetches with `AbortController`.
3. Use `<Dialog>` with inline Zod field errors for create/edit forms and `<AlertDialog>` confirmation for destructive deletes.
4. Register the new route in `NAV_GROUPS` and `ROUTE_BREADCRUMBS` inside `src/lib/navigation.ts` so Sidebar, Topbar Breadcrumbs, and the `Cmd+K` Command Palette stay synchronized.

## 5. Verification

1. Add unit tests in `src/lib/__tests__/` for permission helpers, Zod validators, and diff helpers (mirroring `projects.test.ts`).
2. Extend `e2e/smoke.spec.ts` to cover navigation, URL filter persistence, CRUD mutations, and RBAC enforcement.
3. Run `npm run format && npm run lint && npm run typecheck && npm run test && npm run build`.
