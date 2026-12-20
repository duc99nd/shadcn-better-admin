import { sql } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import type { DbDialect } from "@/db/dialect";
import { user } from "@/db/schema";

export interface HealthCheckPayload {
  status: "ok" | "degraded";
  database: "ok" | "unavailable";
  dialect: DbDialect;
  timestamp: string;
}

export interface HealthCheckResult {
  httpStatus: 200 | 503;
  payload: HealthCheckPayload;
}

type SelectCapableDb = Pick<AppDatabase, "select">;

/**
 * Verifies database reachability and schema readiness using a portable Drizzle query
 * that runs identically on SQLite and PostgreSQL. Never surfaces raw driver errors.
 */
export async function checkHealth(
  database: SelectCapableDb,
  dialect: DbDialect
): Promise<HealthCheckResult> {
  const timestamp = new Date().toISOString();
  try {
    await database
      .select({ probe: sql<number>`1` })
      .from(user)
      .limit(1);

    return {
      httpStatus: 200,
      payload: {
        status: "ok",
        database: "ok",
        dialect,
        timestamp,
      },
    };
  } catch {
    return {
      httpStatus: 503,
      payload: {
        status: "degraded",
        database: "unavailable",
        dialect,
        timestamp,
      },
    };
  }
}
