import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "drizzle-kit";

function readDatabaseUrlFromEnvFiles(): string | undefined {
  for (const fileName of [".env.local", ".env"]) {
    const filePath = path.resolve(process.cwd(), fileName);
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const match = trimmed.match(/^DATABASE_URL\s*=\s*(.*)$/);
      if (match?.[1]) {
        return match[1].trim().replace(/^["']|["']$/g, "");
      }
    }
  }
  return undefined;
}

const databaseUrl =
  process.env.DATABASE_URL?.trim() || readDatabaseUrlFromEnvFiles() || "file:./data/app.db";
const isPostgres = /^postgres(ql)?:\/\//i.test(databaseUrl);

// SQLite creates the database file but not its folder, which is missing in a fresh clone.
const sqliteFile = databaseUrl.replace(/^file:/, "");
if (!isPostgres && databaseUrl.startsWith("file:") && sqliteFile !== ":memory:") {
  fs.mkdirSync(path.dirname(path.resolve(process.cwd(), sqliteFile)), { recursive: true });
}

export default defineConfig({
  schema: isPostgres ? "./src/db/schema.pg.ts" : "./src/db/schema.sqlite.ts",
  out: isPostgres ? "./drizzle/pg" : "./drizzle/sqlite",
  dialect: isPostgres ? "postgresql" : "sqlite",
  dbCredentials: {
    url: databaseUrl,
  },
});
