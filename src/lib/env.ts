const DEV_FALLBACK_SECRET = "local-dev-only-better-auth-secret-please-run-setup-32";

export type EmailProviderType = "console" | "smtp" | "resend";
export type RateLimitStorageType = "memory" | "database";

export function isDemoMode(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.DEMO_MODE?.trim().toLowerCase();
  if (env.NODE_ENV === "production") {
    return raw === "true";
  }
  if (raw === undefined || raw === "") {
    return true;
  }
  return raw === "true";
}

export function isTrustedProxy(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TRUST_PROXY?.trim().toLowerCase() === "true";
}

export function isEmailVerificationRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.REQUIRE_EMAIL_VERIFICATION?.trim().toLowerCase() === "true";
}

export function getRateLimitStorage(
  env: Partial<NodeJS.ProcessEnv> = process.env
): RateLimitStorageType {
  const raw = env.RATE_LIMIT_STORAGE?.trim().toLowerCase();
  if (raw === "database") {
    return "database";
  }
  return "memory";
}

export function isHibpCheckEnabled(env: Partial<NodeJS.ProcessEnv> = process.env): boolean {
  return env.ENABLE_HIBP_CHECK?.trim().toLowerCase() === "true";
}

export function getPasskeyRpId(env: Partial<NodeJS.ProcessEnv> = process.env): string {
  const explicit = env.PASSKEY_RP_ID?.trim();
  if (explicit) {
    return explicit;
  }
  const baseUrl = env.BETTER_AUTH_URL?.trim();
  if (baseUrl) {
    try {
      return new URL(baseUrl).hostname;
    } catch {
      // Fallback to localhost if BETTER_AUTH_URL is malformed
    }
  }
  return "localhost";
}

export function getEmailProvider(env: NodeJS.ProcessEnv = process.env): EmailProviderType {
  const raw = env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (raw === "smtp" || raw === "resend" || raw === "console") {
    return raw;
  }
  return "console";
}

export function getEmailFrom(env: NodeJS.ProcessEnv = process.env): string {
  return env.EMAIL_FROM?.trim() || "shadcn-better-admin <no-reply@shadcn-better-admin.dev>";
}

export function getEmailCaptureFile(env: NodeJS.ProcessEnv = process.env): string | undefined {
  // Never allow file-based email capture in non-demo production environments
  if (env.NODE_ENV === "production" && !isDemoMode(env)) {
    return undefined;
  }
  const value = env.EMAIL_CAPTURE_FILE?.trim();
  return value || undefined;
}

export function getDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env.DATABASE_URL?.trim() || "file:./data/app.db";
}

export function getAuthSecret(): string {
  const configured = process.env.BETTER_AUTH_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }

  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  if (process.env.NODE_ENV === "production" && !isBuildPhase) {
    throw new Error(
      "BETTER_AUTH_SECRET must be set to a strong random value (>= 32 chars) in production."
    );
  }

  return DEV_FALLBACK_SECRET;
}

export function getAuthBaseUrl(): string | undefined {
  const configured = process.env.BETTER_AUTH_URL?.trim();
  if (configured) {
    return configured;
  }
  if (process.env.NODE_ENV !== "production") {
    return "http://localhost:3000";
  }
  return undefined;
}

export interface ConfiguredOAuthProviders {
  github: boolean;
  google: boolean;
}

export function getConfiguredOAuthProviders(): ConfiguredOAuthProviders {
  return {
    github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  };
}
