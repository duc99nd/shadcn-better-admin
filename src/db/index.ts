import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { getDatabaseUrl } from "@/lib/env";
import * as schema from "./schema";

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

const globalForDb = globalThis as unknown as {
  __libsqlClient?: Client;
  __drizzleDb?: LibSQLDatabase<typeof schema>;
};

function createDbInstance(): { client: Client; db: LibSQLDatabase<typeof schema> } {
  const url = getDatabaseUrl();
  ensureSqliteDirectory(url);

  const client = createClient({
    url,
    authToken: process.env.DATABASE_AUTH_TOKEN,
  });

  const db = drizzle(client, { schema });
  return { client, db };
}

const instance =
  globalForDb.__libsqlClient && globalForDb.__drizzleDb
    ? { client: globalForDb.__libsqlClient, db: globalForDb.__drizzleDb }
    : createDbInstance();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__libsqlClient = instance.client;
  globalForDb.__drizzleDb = instance.db;
}

export const sqliteClient = instance.client;
export const db = instance.db;
export { schema };
