import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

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
const dataDir = path.join(rootDir, "data");

for (const suffix of ["", "-journal", "-shm", "-wal"]) {
  const file = path.join(dataDir, `app.db${suffix}`);
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
  }
}

console.log("[db:reset] Removed local SQLite database files.");

const ext = process.platform === "win32" ? ".cmd" : "";
const drizzleBin = path.join(rootDir, "node_modules", ".bin", `drizzle-kit${ext}`);
const tsxBin = path.join(rootDir, "node_modules", ".bin", `tsx${ext}`);

execSync(`"${drizzleBin}" push --force`, { cwd: rootDir, stdio: "inherit" });
execSync(`"${tsxBin}" src/db/seed.ts`, { cwd: rootDir, stdio: "inherit" });
