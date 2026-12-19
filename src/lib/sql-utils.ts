import { sql, type AnyColumn, type SQL } from "drizzle-orm";
import { detectDbDialect, type DbDialect } from "@/db/dialect";

/**
 * Escapes SQL LIKE / ILIKE wildcards (`%`, `_`) and the escape character (`\`)
 * so user search input is treated strictly as literal characters.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Builds a dialect-aware parameterized contains predicate that safely neutralizes
 * `%`, `_`, and `\` in search input:
 * - PostgreSQL: `ILIKE '%...%' ESCAPE '\'` (case-insensitive)
 * - SQLite: `LIKE '%...%' ESCAPE '\'` (ASCII case-insensitive)
 */
export function sqlLikeContains(
  column: AnyColumn,
  rawTerm: string,
  dialect: DbDialect = detectDbDialect()
): SQL {
  const escaped = escapeLikePattern(rawTerm);
  const pattern = `%${escaped}%`;
  if (dialect === "pg") {
    return sql`${column} ILIKE ${pattern} ESCAPE '\\'`;
  }
  return sql`${column} LIKE ${pattern} ESCAPE '\\'`;
}
