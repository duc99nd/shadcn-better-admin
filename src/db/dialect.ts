import { getDatabaseUrl } from "@/lib/env";

export type DbDialect = "sqlite" | "pg";

/**
 * Detects whether a `DATABASE_URL` targets PostgreSQL (`postgres://` or `postgresql://`)
 * or SQLite/libSQL (`file:...`, `libsql://`, `:memory:`, or default local file).
 */
export function detectDbDialect(databaseUrl: string = getDatabaseUrl()): DbDialect {
  return /^postgres(ql)?:\/\//i.test(databaseUrl.trim()) ? "pg" : "sqlite";
}

export function getDbDialectLabel(dialect: DbDialect = detectDbDialect()): "PostgreSQL" | "SQLite" {
  return dialect === "pg" ? "PostgreSQL" : "SQLite";
}
