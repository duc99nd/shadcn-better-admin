/**
 * Refuses to execute demo seeding in production unless explicitly overridden via
 * CLI flag `--allow-production-seed` or environment variable `ALLOW_PRODUCTION_SEED=true`.
 */
export function assertSeedAllowed(
  env: NodeJS.ProcessEnv = process.env,
  argv: readonly string[] = process.argv
): void {
  if (env.NODE_ENV !== "production") {
    return;
  }

  const hasCliFlag = argv.includes("--allow-production-seed");
  const hasEnvFlag = env.ALLOW_PRODUCTION_SEED?.trim().toLowerCase() === "true";

  if (!hasCliFlag && !hasEnvFlag) {
    throw new Error(
      "Refusing to run demo seed script in production (NODE_ENV=production). Pass --allow-production-seed or set ALLOW_PRODUCTION_SEED=true to explicitly override."
    );
  }
}
