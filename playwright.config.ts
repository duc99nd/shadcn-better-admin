import fs from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const BASE_URL = `http://localhost:${PORT}`;
const PROBE_URL = `http://[::1]:${PORT}/sign-in`;
const hasStandaloneBuild = fs.existsSync(
  path.join(process.cwd(), ".next", "standalone", "server.js")
);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: hasStandaloneBuild
      ? `node scripts/reset-db.mjs && node scripts/start-standalone.mjs`
      : `node scripts/reset-db.mjs && ./node_modules/.bin/next dev -H :: -p ${PORT}`,
    url: PROBE_URL,
    reuseExistingServer: false,
    stdout: "pipe",
    stderr: "pipe",
    timeout: 60_000,
    env: {
      ...process.env,
      PORT: String(PORT),
      HOSTNAME: "::",
      BETTER_AUTH_SECRET:
        process.env.BETTER_AUTH_SECRET ?? "e2e-test-only-placeholder-secret-32-chars",
      BETTER_AUTH_URL: BASE_URL,
      DEMO_MODE: "true",
      DATABASE_URL: process.env.DATABASE_URL ?? "file:./data/app.db",
      EMAIL_PROVIDER: "console",
      EMAIL_CAPTURE_FILE: process.env.EMAIL_CAPTURE_FILE ?? "data/e2e-emails.jsonl",
    },
  },
});
