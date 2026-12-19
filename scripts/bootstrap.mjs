import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import pg from "pg";

const rootDir = process.cwd();
const envLocalPath = path.join(rootDir, ".env.local");
const envPath = path.join(rootDir, ".env");
const dataDir = path.join(rootDir, "data");

function ensureEnvFile() {
  if (process.env.NODE_ENV === "production") {
    return;
  }
  if (fs.existsSync(envLocalPath) || fs.existsSync(envPath)) {
    return;
  }

  const secret = crypto.randomBytes(32).toString("base64url");
  const content = [
    "# Auto-generated for local quickstart by scripts/bootstrap.mjs",
    `BETTER_AUTH_SECRET="${secret}"`,
    'BETTER_AUTH_URL="http://localhost:3000"',
    'DATABASE_URL="file:./data/app.db"',
    'DEMO_MODE="true"',
    'EMAIL_PROVIDER="console"',
    "",
  ].join("\n");

  fs.writeFileSync(envLocalPath, content, "utf8");
  console.log("[bootstrap] Created .env.local with a generated BETTER_AUTH_SECRET.");
}

function readDatabaseUrlFromEnvFiles() {
  for (const filePath of [envLocalPath, envPath]) {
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

function resolveBin(name) {
  const ext = process.platform === "win32" ? ".cmd" : "";
  return path.join(rootDir, "node_modules", ".bin", `${name}${ext}`);
}

function pushAndSeed(databaseUrl) {
  const drizzleBin = resolveBin("drizzle-kit");
  const tsxBin = resolveBin("tsx");
  const env = { ...process.env, DATABASE_URL: databaseUrl };

  execSync(`"${drizzleBin}" push --force`, { cwd: rootDir, stdio: "inherit", env });
  execSync(`"${tsxBin}" src/db/seed.ts`, { cwd: rootDir, stdio: "inherit", env });
}

async function ensureDatabase() {
  const databaseUrl =
    process.env.DATABASE_URL?.trim() || readDatabaseUrlFromEnvFiles() || "file:./data/app.db";
  const isPostgres = /^postgres(ql)?:\/\//i.test(databaseUrl);

  if (isPostgres) {
    const client = new pg.Client({ connectionString: databaseUrl });
    try {
      await client.connect();
      const result = await client.query(`SELECT to_regclass('public."user"') AS tbl`);
      const initialized = Boolean(result.rows[0]?.tbl);
      if (initialized) {
        return;
      }
    } finally {
      await client.end().catch(() => undefined);
    }

    console.log("[bootstrap] Initializing PostgreSQL schema and seeding demo data...");
    pushAndSeed(databaseUrl);
    return;
  }

  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const rawFile = databaseUrl.replace(/^file:/, "") || "./data/app.db";
  const dbPath = path.resolve(rootDir, rawFile);
  if (fs.existsSync(dbPath) && fs.statSync(dbPath).size > 0) {
    return;
  }

  console.log("[bootstrap] Initializing SQLite schema and seeding demo data...");
  pushAndSeed(databaseUrl);
}

ensureEnvFile();
ensureDatabase().catch((error) => {
  console.error("[bootstrap] Database initialization failed:", error);
  process.exit(1);
});
