import crypto from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import { apiKey, user } from "@/db/schema";
import {
  API_KEY_PREFIX,
  API_KEY_SCOPES,
  MAX_ACTIVE_API_KEYS_PER_USER,
  resolveApiKeyExpiryDate,
  type ApiKeyExpiryOption,
  type ApiKeyItem,
  type ApiKeyScope,
} from "@/lib/api-key-constants";
import { normalizeRole, type AppRole } from "@/lib/permissions";

export interface GeneratedApiKey {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey, "utf8").digest("hex");
}

export function generateApiKey(): GeneratedApiKey {
  const tokenBody = crypto.randomBytes(32).toString("base64url");
  const rawKey = `${API_KEY_PREFIX}${tokenBody}`;
  const keyPrefix = rawKey.slice(0, 12);
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export function verifyApiKeyHash(candidateHashHex: string, storedHashHex: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(candidateHashHex) || !/^[0-9a-f]{64}$/i.test(storedHashHex)) {
    return false;
  }
  const a = Buffer.from(candidateHashHex, "hex");
  const b = Buffer.from(storedHashHex, "hex");
  if (a.length !== b.length || a.length !== 32) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

const VALID_SCOPE_SET = new Set<string>(API_KEY_SCOPES);

export function parseApiKeyScopes(raw: string): ApiKeyScope[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(
      (value): value is ApiKeyScope => typeof value === "string" && VALID_SCOPE_SET.has(value)
    );
  } catch {
    return [];
  }
}

export function serializeApiKey(row: {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}): ApiKeyItem {
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: parseApiKeyScopes(row.scopes),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function hasBearerAuthorization(request: Request): boolean {
  const header = request.headers.get("authorization");
  return typeof header === "string" && /^Bearer\s+/i.test(header.trim());
}

export function extractBearerApiKey(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = header.trim().match(/^Bearer\s+(\S+)$/i);
  const token = match?.[1];
  if (!token || !token.startsWith(API_KEY_PREFIX) || token.length < 24) {
    return null;
  }
  return token;
}

export type ApiKeyAuthResult =
  | {
      ok: true;
      apiKey: {
        id: string;
        name: string;
        keyPrefix: string;
        scopes: ApiKeyScope[];
      };
      user: {
        id: string;
        name: string;
        email: string;
        role: AppRole;
      };
    }
  | {
      ok: false;
      status: 401 | 403;
      error: string;
    };

/**
 * Authenticates a `Bearer sba_...` API key against the SHA-256 hash stored in `api_key`,
 * verifies constant-time hash equality, revocation, expiration, owner suspension status,
 * and required scope, and records `lastUsedAt`.
 */
export async function authenticateApiKey(
  database: AppDatabase,
  request: Request,
  requiredScope: ApiKeyScope,
  now: Date = new Date()
): Promise<ApiKeyAuthResult> {
  const rawToken = extractBearerApiKey(request);
  if (!rawToken) {
    return { ok: false, status: 401, error: "Invalid or malformed Bearer API key" };
  }

  const candidateHash = hashApiKey(rawToken);
  const [row] = await database
    .select({
      id: apiKey.id,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      keyHash: apiKey.keyHash,
      scopes: apiKey.scopes,
      expiresAt: apiKey.expiresAt,
      revokedAt: apiKey.revokedAt,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      userRole: user.role,
      userBanned: user.banned,
      userBanExpires: user.banExpires,
    })
    .from(apiKey)
    .innerJoin(user, eq(apiKey.userId, user.id))
    .where(eq(apiKey.keyHash, candidateHash))
    .limit(1);

  if (!row || !verifyApiKeyHash(candidateHash, row.keyHash)) {
    return { ok: false, status: 401, error: "Invalid API key" };
  }

  if (row.revokedAt) {
    return { ok: false, status: 401, error: "API key has been revoked" };
  }

  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, status: 401, error: "API key has expired" };
  }

  if (row.userBanned && (!row.userBanExpires || row.userBanExpires.getTime() > now.getTime())) {
    return { ok: false, status: 403, error: "Account suspended by an administrator" };
  }

  const scopes = parseApiKeyScopes(row.scopes);
  if (!scopes.includes(requiredScope)) {
    return {
      ok: false,
      status: 403,
      error: `Forbidden: API key lacks required scope (${requiredScope})`,
    };
  }

  await database.update(apiKey).set({ lastUsedAt: now }).where(eq(apiKey.id, row.id));

  return {
    ok: true,
    apiKey: {
      id: row.id,
      name: row.name,
      keyPrefix: row.keyPrefix,
      scopes,
    },
    user: {
      id: row.userId,
      name: row.userName,
      email: row.userEmail,
      role: normalizeRole(row.userRole),
    },
  };
}

export async function listUserApiKeys(
  database: AppDatabase,
  userId: string
): Promise<ApiKeyItem[]> {
  const rows = await database
    .select({
      id: apiKey.id,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      scopes: apiKey.scopes,
      lastUsedAt: apiKey.lastUsedAt,
      expiresAt: apiKey.expiresAt,
      revokedAt: apiKey.revokedAt,
      createdAt: apiKey.createdAt,
    })
    .from(apiKey)
    .where(eq(apiKey.userId, userId))
    .orderBy(desc(apiKey.createdAt));

  return rows.map(serializeApiKey);
}

export type CreateUserApiKeyResult =
  { ok: true; item: ApiKeyItem; rawKey: string } | { ok: false; status: 400; error: string };

export async function createUserApiKey(
  database: AppDatabase,
  params: {
    userId: string;
    name: string;
    scopes: ApiKeyScope[];
    expiresIn: ApiKeyExpiryOption;
    now?: Date;
  }
): Promise<CreateUserApiKeyResult> {
  const now = params.now ?? new Date();
  const activeKeys = await database
    .select({ id: apiKey.id, expiresAt: apiKey.expiresAt })
    .from(apiKey)
    .where(and(eq(apiKey.userId, params.userId), isNull(apiKey.revokedAt)));

  const liveCount = activeKeys.filter(
    (k) => !k.expiresAt || k.expiresAt.getTime() > now.getTime()
  ).length;
  if (liveCount >= MAX_ACTIVE_API_KEYS_PER_USER) {
    return {
      ok: false,
      status: 400,
      error: `Maximum of ${MAX_ACTIVE_API_KEYS_PER_USER} active API keys per account reached. Revoke an existing key first.`,
    };
  }

  const { rawKey, keyPrefix, keyHash } = generateApiKey();
  const expiresAt = resolveApiKeyExpiryDate(params.expiresIn, now);
  const id = crypto.randomUUID();
  const scopesJson = JSON.stringify(params.scopes);

  await database.insert(apiKey).values({
    id,
    userId: params.userId,
    name: params.name,
    keyPrefix,
    keyHash,
    scopes: scopesJson,
    lastUsedAt: null,
    expiresAt,
    revokedAt: null,
    createdAt: now,
  });

  return {
    ok: true,
    rawKey,
    item: {
      id,
      name: params.name,
      keyPrefix,
      scopes: params.scopes,
      lastUsedAt: null,
      expiresAt: expiresAt ? expiresAt.toISOString() : null,
      revokedAt: null,
      createdAt: now.toISOString(),
    },
  };
}

export type RevokeApiKeyResult =
  | { ok: true; key: { id: string; name: string; keyPrefix: string }; revokedAt: Date }
  | { ok: false; status: 404 | 409; error: string };

export async function revokeApiKeyRecord(
  database: AppDatabase,
  params: { keyId: string; userId: string; now?: Date }
): Promise<RevokeApiKeyResult> {
  const [existing] = await database
    .select({
      id: apiKey.id,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      revokedAt: apiKey.revokedAt,
    })
    .from(apiKey)
    .where(and(eq(apiKey.id, params.keyId), eq(apiKey.userId, params.userId)))
    .limit(1);

  if (!existing) {
    return { ok: false, status: 404, error: "API key not found" };
  }

  if (existing.revokedAt) {
    return { ok: false, status: 409, error: "API key is already revoked" };
  }

  const now = params.now ?? new Date();
  await database
    .update(apiKey)
    .set({ revokedAt: now })
    .where(and(eq(apiKey.id, params.keyId), eq(apiKey.userId, params.userId)));

  return {
    ok: true,
    key: {
      id: existing.id,
      name: existing.name,
      keyPrefix: existing.keyPrefix,
    },
    revokedAt: now,
  };
}
