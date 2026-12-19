import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import pg from "pg";

if (process.env.NODE_ENV === "production") {
  const hasCliFlag = process.argv.includes("--allow-production-seed");
  const hasEnvFlag = process.env.ALLOW_PRODUCTION_SEED?.trim().toLowerCase() === "true";
  if (!hasCliFlag && !hasEnvFlag) {
    console.error(
      "[db:reset] Refusing to wipe and re-seed database in production (NODE_ENV=production). Pass --allow-production-seed or set ALLOW_PRODUCTION_SEED=true to override."
    );
    process.exit(1);
  }
}

const rootDir = process.cwd();

function readDatabaseUrlFromEnvFiles() {
  for (const fileName of [".env.local", ".env"]) {
    const filePath = path.join(rootDir, fileName);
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

async function reset() {
  if (isPostgres) {
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      await client.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
      console.log("[db:reset] Reset PostgreSQL public schema.");
    } finally {
      await client.end();
    }
  } else {
    const rawFile = databaseUrl.replace(/^file:/, "") || "./data/app.db";
    if (rawFile !== ":memory:") {
      const resolved = path.resolve(rootDir, rawFile);
      for (const suffix of ["", "-journal", "-shm", "-wal"]) {
        const file = `${resolved}${suffix}`;
        if (fs.existsSync(file)) {
          fs.unlinkSync(file);
        }
      }
      console.log(`[db:reset] Removed local SQLite database files (${rawFile}).`);
    }
  }

  // Clear local E2E email capture file if present
  const captureFile = process.env.EMAIL_CAPTURE_FILE?.trim();
  if (captureFile) {
    const resolvedCapture = path.resolve(rootDir, captureFile);
    if (fs.existsSync(resolvedCapture)) {
      fs.unlinkSync(resolvedCapture);
    }
  }

  const ext = process.platform === "win32" ? ".cmd" : "";
  const drizzleBin = path.join(rootDir, "node_modules", ".bin", `drizzle-kit${ext}`);
  const tsxBin = path.join(rootDir, "node_modules", ".bin", `tsx${ext}`);
  const childEnv = { ...process.env, DATABASE_URL: databaseUrl };

  execSync(`"${drizzleBin}" push --force`, { cwd: rootDir, stdio: "inherit", env: childEnv });
  execSync(`"${tsxBin}" src/db/seed.ts`, { cwd: rootDir, stdio: "inherit", env: childEnv });
}

reset().catch((error) => {
  console.error("[db:reset] Failed:", error);
  process.exit(1);
});
