import { z } from "zod";

export const API_KEY_PREFIX = "sba_";

export const API_KEY_SCOPES = ["projects:read", "projects:write"] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const API_KEY_SCOPE_META: Record<ApiKeyScope, { label: string; description: string }> = {
  "projects:read": {
    label: "Read projects",
    description: "List and query projects via GET /api/projects.",
  },
  "projects:write": {
    label: "Write projects",
    description: "Create projects via POST /api/projects (bounded by your RBAC role).",
  },
};

export const API_KEY_EXPIRY_OPTIONS = ["30d", "90d", "365d", "never"] as const;
export type ApiKeyExpiryOption = (typeof API_KEY_EXPIRY_OPTIONS)[number];

export const API_KEY_EXPIRY_LABELS: Record<ApiKeyExpiryOption, string> = {
  "30d": "30 days",
  "90d": "90 days (recommended)",
  "365d": "1 year",
  never: "No expiration",
};

export const MAX_ACTIVE_API_KEYS_PER_USER = 25;

export const createApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Key name must be at least 2 characters")
    .max(60, "Key name must be 60 characters or fewer"),
  scopes: z
    .array(z.enum(API_KEY_SCOPES))
    .min(1, "Select at least one scope")
    .transform((items) => Array.from(new Set(items))),
  expiresIn: z.enum(API_KEY_EXPIRY_OPTIONS).default("90d"),
});

export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

export interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: ApiKeyScope[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export type ApiKeyStatus = "active" | "revoked" | "expired";

export function getApiKeyStatus(
  item: Pick<ApiKeyItem, "revokedAt" | "expiresAt">,
  nowMs: number = Date.now()
): ApiKeyStatus {
  if (item.revokedAt) {
    return "revoked";
  }
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= nowMs) {
    return "expired";
  }
  return "active";
}

export function resolveApiKeyExpiryDate(
  expiresIn: ApiKeyExpiryOption,
  now: Date = new Date()
): Date | null {
  if (expiresIn === "never") {
    return null;
  }
  const days = expiresIn === "30d" ? 30 : expiresIn === "90d" ? 90 : 365;
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}
