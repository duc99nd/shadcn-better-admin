import { z } from "zod";

/**
 * Client-safe Projects domain module: constants, Zod schemas, and pure helpers.
 * Shared by the API routes, the dialog form (inline validation), and unit tests.
 * Do NOT import `@/db` or Node.js modules here — client components import this file.
 */

export const PROJECT_STATUSES = ["active", "paused", "archived"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_META: Record<
  ProjectStatus,
  { label: string; badgeVariant: "success" | "warning" | "secondary" }
> = {
  active: { label: "Active", badgeVariant: "success" },
  paused: { label: "Paused", badgeVariant: "warning" },
  archived: { label: "Archived", badgeVariant: "secondary" },
};

export const PROJECT_SORT_FIELDS = ["name", "status", "createdAt", "updatedAt"] as const;
export type ProjectSortField = (typeof PROJECT_SORT_FIELDS)[number];

export const PROJECT_NAME_MAX = 120;
export const PROJECT_DESCRIPTION_MAX = 2000;

/** Query values for the owner filter: every owner, nobody, or one user id. */
export const OWNER_FILTER_ALL = "all";
export const OWNER_FILTER_UNASSIGNED = "unassigned";

const nameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(PROJECT_NAME_MAX, `Name must be at most ${PROJECT_NAME_MAX} characters`);

// Empty / whitespace-only descriptions are stored as NULL.
const descriptionSchema = z
  .string()
  .trim()
  .max(PROJECT_DESCRIPTION_MAX, `Description must be at most ${PROJECT_DESCRIPTION_MAX} characters`)
  .nullable()
  .transform((value) => (value === null || value === "" ? null : value));

const statusSchema = z.enum(PROJECT_STATUSES, { error: "Choose a valid status" });
const ownerIdSchema = z.string().trim().min(1).max(64).nullable();

export const createProjectSchema = z.object({
  name: nameSchema,
  description: descriptionSchema.optional(),
  status: statusSchema.default("active"),
  /** `undefined` -> the creating user; explicit `null` -> unassigned. */
  ownerId: ownerIdSchema.optional(),
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z
  .object({
    name: nameSchema.optional(),
    description: descriptionSchema.optional(),
    status: statusSchema.optional(),
    ownerId: ownerIdSchema.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: "Provide at least one field to update",
  });
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const projectFilterSchema = z.object({
  search: z.string().trim().max(120).optional().default(""),
  status: z
    .enum(["all", ...PROJECT_STATUSES])
    .optional()
    .default("all"),
  owner: z.string().trim().max(64).optional().default(OWNER_FILTER_ALL),
  sortBy: z.enum(PROJECT_SORT_FIELDS).optional().default("updatedAt"),
  sortDir: z.enum(["asc", "desc"]).optional().default("desc"),
});
export type ProjectFilters = z.infer<typeof projectFilterSchema>;

export const projectListQuerySchema = projectFilterSchema.extend({
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(5).max(50).optional().default(10),
});
export type ProjectListQuery = z.infer<typeof projectListQuerySchema>;

export interface FieldChange {
  before: unknown;
  after: unknown;
}

export interface ProjectSnapshot {
  name: string;
  description: string | null;
  status: string;
  ownerId: string | null;
}

/**
 * Compares the stored project with a validated patch and returns only the fields
 * whose value really changes (`{ field: { before, after } }`) — used for both
 * skipping no-op writes and the `project.updated` audit metadata.
 */
export function diffProjectFields(
  before: ProjectSnapshot,
  patch: UpdateProjectInput
): Record<string, FieldChange> {
  const changes: Record<string, FieldChange> = {};
  const keys = ["name", "description", "status", "ownerId"] as const;
  for (const key of keys) {
    const next = patch[key];
    if (next !== undefined && next !== before[key]) {
      changes[key] = { before: before[key], after: next };
    }
  }
  return changes;
}

/** Flattens Zod issues into `{ field: firstMessage }` for inline form errors. */
export function toFieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in errors)) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

export interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  ownerId: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectOwnerOption {
  id: string;
  name: string;
  email: string;
}
