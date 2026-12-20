import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { assertAdminsRemain, LastAdminError } from "@/lib/admin-invariants";
import { extractRequestContext } from "@/lib/audit";
import { auth, IMPERSONATION_BLOCKED_PATHS } from "@/lib/auth";
import { verifySameOrigin, withImpersonationMetadata } from "@/lib/auth-guard";
import {
  getPasskeyRpId,
  getRateLimitStorage,
  isDemoMode,
  isHibpCheckEnabled,
  isTrustedProxy,
} from "@/lib/env";
import { adminRole } from "@/lib/permissions";
import { assertSeedAllowed } from "@/lib/seed-guard";
import { escapeLikePattern } from "@/lib/sql-utils";
import { proxy } from "@/proxy";

function makeRequest(url: string, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers,
  });
}

afterEach(() => {
  delete process.env.TRUST_PROXY;
});

describe("SQL LIKE wildcard escaping", () => {
  it("escapes %, _, and backslash literals", () => {
    expect(escapeLikePattern("normal")).toBe("normal");
    expect(escapeLikePattern("100%")).toBe("100\\%");
    expect(escapeLikePattern("user_name")).toBe("user\\_name");
    expect(escapeLikePattern("a\\b%c_d")).toBe("a\\\\b\\%c\\_d");
  });
});

describe("Same-origin CSRF guard & TRUST_PROXY modes", () => {
  it("allows matching Origin and Referer headers", () => {
    expect(
      verifySameOrigin(
        makeRequest("http://localhost:3000/api/users", {
          origin: "http://localhost:3000",
        })
      ).ok
    ).toBe(true);

    expect(
      verifySameOrigin(
        makeRequest("http://localhost:3000/api/users", {
          referer: "http://localhost:3000/dashboard/users?role=admin",
        })
      ).ok
    ).toBe(true);
  });

  it("rejects spoofed x-forwarded-host/proto by default when TRUST_PROXY is not true", () => {
    delete process.env.TRUST_PROXY;
    expect(isTrustedProxy()).toBe(false);

    const spoofed = verifySameOrigin(
      makeRequest("http://127.0.0.1:3000/api/users", {
        origin: "https://spoofed.example",
        "x-forwarded-host": "spoofed.example",
        "x-forwarded-proto": "https",
      })
    );
    expect(spoofed.ok).toBe(false);
    if (!spoofed.ok) {
      expect(spoofed.response.status).toBe(403);
    }

    process.env.TRUST_PROXY = "false";
    const stillSpoofed = verifySameOrigin(
      makeRequest("http://127.0.0.1:3000/api/users", {
        origin: "https://spoofed.example",
        "x-forwarded-host": "spoofed.example",
        "x-forwarded-proto": "https",
      })
    );
    expect(stillSpoofed.ok).toBe(false);
  });

  it("allows matching forwarded host and protocol ONLY when TRUST_PROXY=true", () => {
    process.env.TRUST_PROXY = "true";
    expect(isTrustedProxy()).toBe(true);

    const allowed = verifySameOrigin(
      makeRequest("http://127.0.0.1:3000/api/users", {
        origin: "https://admin.example.com",
        "x-forwarded-host": "admin.example.com",
        "x-forwarded-proto": "https",
      })
    );
    expect(allowed.ok).toBe(true);

    const mismatch = verifySameOrigin(
      makeRequest("http://127.0.0.1:3000/api/users", {
        origin: "https://evil.example.com",
        "x-forwarded-host": "admin.example.com",
        "x-forwarded-proto": "https",
      })
    );
    expect(mismatch.ok).toBe(false);
  });

  it("extracts forwarded client IP only when TRUST_PROXY=true", () => {
    const hdrs = new Headers({
      "x-forwarded-for": "203.0.113.55, 10.0.0.1",
      "user-agent": "Vitest/1.0",
    });

    delete process.env.TRUST_PROXY;
    expect(extractRequestContext(hdrs)).toEqual({
      ipAddress: "127.0.0.1",
      userAgent: "Vitest/1.0",
    });

    process.env.TRUST_PROXY = "true";
    expect(extractRequestContext(hdrs)).toEqual({
      ipAddress: "203.0.113.55",
      userAgent: "Vitest/1.0",
    });
  });

  it("blocks cross-origin, missing, and malformed origins", () => {
    const badOrigin = verifySameOrigin(
      makeRequest("http://localhost:3000/api/users", {
        origin: "https://evil.example",
      })
    );
    expect(badOrigin.ok).toBe(false);
    if (!badOrigin.ok) {
      expect(badOrigin.response.status).toBe(403);
    }

    const badReferer = verifySameOrigin(
      makeRequest("http://localhost:3000/api/users", {
        referer: "https://evil.example/csrf.html",
      })
    );
    expect(badReferer.ok).toBe(false);

    expect(verifySameOrigin(makeRequest("http://localhost:3000/api/users")).ok).toBe(false);
    expect(
      verifySameOrigin(makeRequest("http://localhost:3000/api/users", { origin: "null" })).ok
    ).toBe(false);
    expect(
      verifySameOrigin(
        makeRequest("http://localhost:3000/api/users", { origin: "javascript://localhost:3000" })
      ).ok
    ).toBe(false);
  });
});

describe("Impersonation audit attribution helper", () => {
  it("merges impersonatedBy id and email into metadata when impersonating", () => {
    expect(
      withImpersonationMetadata(
        { density: "compact" },
        { id: "admin-1", email: "admin@shadcn-better-admin.dev" }
      )
    ).toEqual({
      density: "compact",
      impersonatedBy: {
        id: "admin-1",
        email: "admin@shadcn-better-admin.dev",
      },
    });
  });

  it("preserves metadata untouched when not impersonating", () => {
    expect(withImpersonationMetadata({ density: "comfortable" }, null)).toEqual({
      density: "comfortable",
    });
    expect(withImpersonationMetadata(undefined, null)).toEqual({});
  });
});

describe("Last-admin invariant & admin impersonation boundary", () => {
  it("throws LastAdminError when 0 active admins would remain", async () => {
    const mockTxZero = {
      select: () => ({
        from: () => ({
          where: async () => [{ remaining: 0 }],
        }),
      }),
    } as unknown as Parameters<typeof assertAdminsRemain>[0];

    await expect(assertAdminsRemain(mockTxZero, ["admin-1"])).rejects.toBeInstanceOf(
      LastAdminError
    );

    const mockTxOne = {
      select: () => ({
        from: () => ({
          where: async () => [{ remaining: 1 }],
        }),
      }),
    } as unknown as Parameters<typeof assertAdminsRemain>[0];

    await expect(assertAdminsRemain(mockTxOne, ["admin-1"])).resolves.toBeUndefined();
  });

  it("does not grant impersonate-admins permission to adminRole", () => {
    const allowedUserActions = adminRole.statements.user as readonly string[];
    expect(allowedUserActions).toContain("impersonate");
    expect(allowedUserActions).not.toContain("impersonate-admins");
  });
});

describe("Proxy Content-Security-Policy with per-request nonce", () => {
  it("sets strict CSP directives with a unique cryptographic nonce per request", () => {
    const res1 = proxy(new NextRequest("http://localhost:3000/sign-in"));
    const res2 = proxy(new NextRequest("http://localhost:3000/sign-in"));

    const csp1 = res1.headers.get("content-security-policy") ?? "";
    const csp2 = res2.headers.get("content-security-policy") ?? "";

    expect(csp1).toContain("default-src 'self'");
    expect(csp1).toContain("object-src 'none'");
    expect(csp1).toContain("base-uri 'self'");
    expect(csp1).toContain("form-action 'self'");
    expect(csp1).toContain("frame-ancestors 'none'");

    const nonceMatch1 = csp1.match(/'nonce-([^']+)'/);
    const nonceMatch2 = csp2.match(/'nonce-([^']+)'/);
    expect(nonceMatch1?.[1]).toBeTruthy();
    expect(nonceMatch2?.[1]).toBeTruthy();
    expect(nonceMatch1?.[1]).not.toBe(nonceMatch2?.[1]);
  });
});

describe("Better Auth rateLimit, Passkey impersonation lock, and HIBP env configuration", () => {
  it("enables explicit rate limiting with tight custom rules on sensitive endpoints", () => {
    const rl = auth.options.rateLimit;
    expect(rl?.enabled).toBe(true);
    expect(rl?.storage).toBe(getRateLimitStorage());
    expect(rl?.customRules?.["/sign-in/email"]).toEqual({ window: 60, max: 10 });
    expect(rl?.customRules?.["/passkey/verify-authentication"]).toEqual({ window: 60, max: 10 });
    expect(rl?.customRules?.["/two-factor/verify-totp"]).toEqual({ window: 60, max: 5 });
    expect(rl?.customRules?.["/two-factor/verify-backup-code"]).toEqual({ window: 60, max: 5 });
    expect(rl?.customRules?.["/forget-password"]).toEqual({ window: 300, max: 5 });
    expect(rl?.customRules?.["/request-password-reset"]).toEqual({ window: 300, max: 5 });
  });

  it("blocks passkey mutations while impersonating", () => {
    expect(IMPERSONATION_BLOCKED_PATHS.has("/passkey/generate-register-options")).toBe(true);
    expect(IMPERSONATION_BLOCKED_PATHS.has("/passkey/verify-registration")).toBe(true);
    expect(IMPERSONATION_BLOCKED_PATHS.has("/passkey/delete-passkey")).toBe(true);
    expect(IMPERSONATION_BLOCKED_PATHS.has("/passkey/update-passkey")).toBe(true);
  });

  it("resolves RATE_LIMIT_STORAGE, ENABLE_HIBP_CHECK, and PASSKEY_RP_ID safely", () => {
    expect(getRateLimitStorage({})).toBe("memory");
    expect(getRateLimitStorage({ RATE_LIMIT_STORAGE: "database" })).toBe("database");
    expect(getRateLimitStorage({ RATE_LIMIT_STORAGE: "DATABASE" })).toBe("database");
    expect(getRateLimitStorage({ RATE_LIMIT_STORAGE: "invalid" })).toBe("memory");

    expect(isHibpCheckEnabled({})).toBe(false);
    expect(isHibpCheckEnabled({ ENABLE_HIBP_CHECK: "false" })).toBe(false);
    expect(isHibpCheckEnabled({ ENABLE_HIBP_CHECK: "true" })).toBe(true);

    expect(getPasskeyRpId({})).toBe("localhost");
    expect(getPasskeyRpId({ BETTER_AUTH_URL: "https://admin.example.com:8443" })).toBe(
      "admin.example.com"
    );
    expect(
      getPasskeyRpId({
        BETTER_AUTH_URL: "https://admin.example.com",
        PASSKEY_RP_ID: "example.com",
      })
    ).toBe("example.com");
  });
});

describe("DEMO_MODE production guard & production seed refusal", () => {
  it("disables demo mode in production unless DEMO_MODE is explicitly true", () => {
    expect(isDemoMode({ NODE_ENV: "production" })).toBe(false);
    expect(isDemoMode({ NODE_ENV: "production", DEMO_MODE: "false" })).toBe(false);
    expect(isDemoMode({ NODE_ENV: "production", DEMO_MODE: "1" })).toBe(false);
    expect(isDemoMode({ NODE_ENV: "production", DEMO_MODE: "true" })).toBe(true);
    expect(isDemoMode({ NODE_ENV: "development" })).toBe(true);
    expect(isDemoMode({ NODE_ENV: "development", DEMO_MODE: "false" })).toBe(false);
  });

  it("refuses demo seeding in production without an explicit override flag", () => {
    expect(() => assertSeedAllowed({ NODE_ENV: "production" }, ["node", "seed.ts"])).toThrow(
      /Refusing to run demo seed script in production/
    );
    expect(() =>
      assertSeedAllowed({ NODE_ENV: "production" }, ["node", "seed.ts", "--allow-production-seed"])
    ).not.toThrow();
    expect(() =>
      assertSeedAllowed({ NODE_ENV: "production", ALLOW_PRODUCTION_SEED: "true" }, [
        "node",
        "seed.ts",
      ])
    ).not.toThrow();
    expect(() => assertSeedAllowed({ NODE_ENV: "development" }, ["node", "seed.ts"])).not.toThrow();
  });
});
