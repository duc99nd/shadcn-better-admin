import { and, asc, desc, eq, isNull, or, type SQL } from "drizzle-orm";
import { project, user } from "@/db/schema";
import {
  OWNER_FILTER_ALL,
  OWNER_FILTER_UNASSIGNED,
  type ProjectFilters,
  type ProjectRow,
  type ProjectStatus,
} from "@/lib/projects";
import { sqlLikeContains } from "@/lib/sql-utils";

/**
 * Server-only query building shared by the list and export handlers so both
 * honor exactly the same filters and ordering. Uses portable Drizzle builders only.
 */

export function buildProjectWhere(filters: ProjectFilters): SQL | undefined {
  const conditions: SQL[] = [];

  if (filters.search) {
    const clause = or(
      sqlLikeContains(project.name, filters.search),
      sqlLikeContains(project.description, filters.search)
    );
    if (clause) {
      conditions.push(clause);
    }
  }
  if (filters.status !== "all") {
    conditions.push(eq(project.status, filters.status));
  }
  if (filters.owner === OWNER_FILTER_UNASSIGNED) {
    conditions.push(isNull(project.ownerId));
  } else if (filters.owner !== OWNER_FILTER_ALL) {
    conditions.push(eq(project.ownerId, filters.owner));
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

export function buildProjectOrderBy(filters: Pick<ProjectFilters, "sortBy" | "sortDir">): SQL[] {
  const column =
    filters.sortBy === "name"
      ? project.name
      : filters.sortBy === "status"
        ? project.status
        : filters.sortBy === "createdAt"
          ? project.createdAt
          : project.updatedAt;
  // `id` is a deterministic tie-breaker so pagination never skips or repeats rows.
  return [filters.sortDir === "asc" ? asc(column) : desc(column), asc(project.id)];
}

/** Column selection for a project joined with its (optional) owner. */
export const projectSelection = {
  id: project.id,
  name: project.name,
  description: project.description,
  status: project.status,
  ownerId: project.ownerId,
  ownerName: user.name,
  ownerEmail: user.email,
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
};

export type ProjectQueryRow = {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  ownerId: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export function serializeProject(row: ProjectQueryRow): ProjectRow {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
