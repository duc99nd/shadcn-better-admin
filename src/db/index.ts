import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle as drizzleLibsql, type LibSQLDatabase } from "drizzle-orm/libsql";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getDatabaseUrl } from "@/lib/env";
import { detectDbDialect, type DbDialect } from "./dialect";
import * as pgSchema from "./schema.pg";
import * as schema from "./schema";
import * as sqliteSchema from "./schema.sqlite";

export type AppDatabase = LibSQLDatabase<typeof sqliteSchema>;

function ensureSqliteDirectory(databaseUrl: string): void {
  if (!databaseUrl.startsWith("file:")) {
    return;
  }
  const filePath = databaseUrl.replace(/^file:/, "");
  if (filePath === ":memory:" || !filePath) {
    return;
  }
  const resolved = path.resolve(/*turbopackIgnore: true*/ process.cwd(), filePath);
  const dir = path.dirname(resolved);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

interface DbContainer {
  dialect: DbDialect;
  db: AppDatabase;
  close: () => Promise<void>;
}

const globalForDb = globalThis as unknown as {
  __dbContainer?: DbContainer;
};

function createDbContainer(): DbContainer {
  const url = getDatabaseUrl();
  const dialect = detectDbDialect(url);

  if (dialect === "pg") {
    const pool = new Pool({
      connectionString: url,
      max: Number(process.env.DATABASE_POOL_MAX ?? "10"),
    });
    const pgDb = drizzlePg(pool, { schema: pgSchema });
    return {
      dialect,
      db: pgDb as unknown as AppDatabase,
      close: async () => {
        await pool.end();
      },
    };
  }

  ensureSqliteDirectory(url);
  const client: Client = createClient({
    url,
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });
  const sqliteDb = drizzleLibsql(client, { schema: sqliteSchema });
  return {
    dialect,
    db: sqliteDb,
    close: async () => {
      client.close();
    },
  };
}

const container = globalForDb.__dbContainer ?? createDbContainer();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__dbContainer = container;
}

export const dbDialect: DbDialect = container.dialect;
export const db: AppDatabase = container.db;
export const closeDb = container.close;
export { schema };
