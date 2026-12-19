import { sql, type SQL } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";

/**
 * Escapes SQL LIKE wildcards (`%`, `_`) and the escape character (`\`)
 * so user search input is treated strictly as literal characters.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Builds a parameterized SQLite `LIKE '%...%' ESCAPE '\'` predicate
 * that safely neutralizes `%`, `_`, and `\` in search input.
 */
export function sqlLikeContains(column: AnySQLiteColumn, rawTerm: string): SQL {
  const escaped = escapeLikePattern(rawTerm);
  return sql`${column} LIKE ${`%${escaped}%`} ESCAPE '\\'`;
}
