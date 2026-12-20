import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.SCREENSHOT_URL ?? "http://localhost:3100";
const OUT_DIR = path.join(process.cwd(), "docs", "screenshots");

async function capture() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();

  // Sign in as Demo Admin, then reload /dashboard cleanly so the sign-in toast is cleared
  await page.goto(`${BASE_URL}/sign-in`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Demo login" }).click();
  await page.waitForURL(/\/dashboard$/);

  // 1. Overview (Light)
  await page.evaluate(() => {
    localStorage.setItem("theme", "light");
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT_DIR, "overview-light.png") });

  // 2. Overview (Dark)
  await page.evaluate(() => {
    localStorage.setItem("theme", "dark");
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT_DIR, "overview-dark.png") });

  // 3. Users & RBAC (Dark)
  await page.goto(`${BASE_URL}/dashboard/users`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Elena Popescu");
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, "users-dark.png") });

  // 4. Projects Reference CRUD Module (Dark)
  await page.goto(`${BASE_URL}/dashboard/projects`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Atlas Billing Migration");
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, "projects-dark.png") });

  // 5. Security & 2FA (Light)
  await page.goto(`${BASE_URL}/dashboard/settings/security`, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    document.documentElement.classList.remove("dark");
    localStorage.setItem("theme", "light");
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, "security-light.png") });

  // 6. Admin User Detail & Recovery Controls (Light)
  await page.goto(`${BASE_URL}/dashboard/users/seed-user-04`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=seed-session-daniel-chrome");
  await page.evaluate(() => {
    document.documentElement.classList.remove("dark");
    localStorage.setItem("theme", "light");
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT_DIR, "user-detail-light.png") });

  await browser.close();
  console.log("[screenshots] Saved 6 screenshots to docs/screenshots/");
}

capture().catch((err) => {
  console.error("[screenshots] Failed:", err);
  process.exit(1);
});
