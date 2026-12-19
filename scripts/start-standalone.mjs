import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const rootDir = process.cwd();
const standaloneDir = path.join(rootDir, ".next", "standalone");
const serverEntry = path.join(standaloneDir, "server.js");

if (!fs.existsSync(serverEntry)) {
  console.error(
    "[start-standalone] Missing .next/standalone/server.js. Run `npm run build` first."
  );
  process.exit(1);
}

// Mirror `.next/static` (and optional `public/`) into `.next/standalone` just like the Dockerfile.
const staticSrc = path.join(rootDir, ".next", "static");
const staticDst = path.join(standaloneDir, ".next", "static");
if (fs.existsSync(staticSrc)) {
  fs.cpSync(staticSrc, staticDst, { recursive: true, force: true });
}

const publicSrc = path.join(rootDir, "public");
const publicDst = path.join(standaloneDir, "public");
if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, publicDst, { recursive: true, force: true });
}

// Resolve relative file paths before `server.js` executes `process.chdir(.next/standalone)`.
const childEnv = { ...process.env };
const rawDbUrl = childEnv.DATABASE_URL?.trim();
if (rawDbUrl && rawDbUrl.startsWith("file:")) {
  const filePart = rawDbUrl.slice("file:".length);
  if (filePart && filePart !== ":memory:" && !path.isAbsolute(filePart)) {
    childEnv.DATABASE_URL = `file:${path.resolve(rootDir, filePart)}`;
  }
}

const rawCaptureFile = childEnv.EMAIL_CAPTURE_FILE?.trim();
if (rawCaptureFile && !path.isAbsolute(rawCaptureFile)) {
  childEnv.EMAIL_CAPTURE_FILE = path.resolve(rootDir, rawCaptureFile);
}

const child = spawn(process.execPath, [serverEntry], {
  cwd: rootDir,
  stdio: "inherit",
  env: childEnv,
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    child.kill(signal);
  });
}

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
