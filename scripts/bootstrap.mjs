import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const rootDir = process.cwd();
const envLocalPath = path.join(rootDir, ".env.local");
const envPath = path.join(rootDir, ".env");
const dataDir = path.join(rootDir, "data");
const dbPath = path.join(dataDir, "app.db");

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
    "",
  ].join("\n");

  fs.writeFileSync(envLocalPath, content, "utf8");
  console.log("[bootstrap] Created .env.local with a generated BETTER_AUTH_SECRET.");
}

function resolveBin(name) {
  const ext = process.platform === "win32" ? ".cmd" : "";
  return path.join(rootDir, "node_modules", ".bin", `${name}${ext}`);
}

function ensureDatabase() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  if (fs.existsSync(dbPath) && fs.statSync(dbPath).size > 0) {
    return;
  }

  console.log("[bootstrap] Initializing SQLite schema and seeding demo data...");
  const drizzleBin = resolveBin("drizzle-kit");
  const tsxBin = resolveBin("tsx");

  execSync(`"${drizzleBin}" push --force`, {
    cwd: rootDir,
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL ?? "file:./data/app.db",
    },
  });

  execSync(`"${tsxBin}" src/db/seed.ts`, {
    cwd: rootDir,
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL ?? "file:./data/app.db",
    },
  });
}

ensureEnvFile();
ensureDatabase();
