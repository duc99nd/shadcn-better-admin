import { describe, expect, it } from "vitest";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { PgDialect } from "drizzle-orm/pg-core";
import { detectDbDialect, getDbDialectLabel } from "@/db/dialect";
import { project as pgProject } from "@/db/schema.pg";
import { project as sqliteProject } from "@/db/schema.sqlite";
import {
  adminRole,
  canCreateProjects,
  canDeleteProjects,
  canEditProjects,
  editorRole,
  viewerRole,
} from "@/lib/permissions";
import {
  createProjectSchema,
  diffProjectFields,
  projectListQuerySchema,
  toFieldErrors,
  updateProjectSchema,
} from "@/lib/projects";
import { sqlLikeContains } from "@/lib/sql-utils";

describe("Projects RBAC matrix", () => {
  it("restricts viewer to read-only, allows editor create/edit, and reserves delete for admin", () => {
    expect(canCreateProjects("viewer")).toBe(false);
    expect(canEditProjects("viewer")).toBe(false);
    expect(canDeleteProjects("viewer")).toBe(false);

    expect(canCreateProjects("editor")).toBe(true);
    expect(canEditProjects("editor")).toBe(true);
    expect(canDeleteProjects("editor")).toBe(false);

    expect(canCreateProjects("admin")).toBe(true);
    expect(canEditProjects("admin")).toBe(true);
    expect(canDeleteProjects("admin")).toBe(true);

    expect(canCreateProjects("unknown")).toBe(false);
    expect(canDeleteProjects(null)).toBe(false);

    expect(viewerRole.statements.project).toEqual(["read"]);
    expect(editorRole.statements.project).toEqual(["create", "read", "update"]);
    expect(adminRole.statements.project).toEqual(["create", "read", "update", "delete"]);
  });
});

describe("Projects Zod validation & diff helpers", () => {
  it("validates create payloads and normalizes whitespace-only descriptions to null", () => {
    const ok = createProjectSchema.safeParse({
      name: "  Zero-Trust Rollout  ",
      description: "   ",
      status: "active",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.name).toBe("Zero-Trust Rollout");
      expect(ok.data.description).toBeNull();
    }

    const bad = createProjectSchema.safeParse({
      name: "   ",
      status: "invalid-status",
    });
    expect(bad.success).toBe(false);
    if (!bad.success) {
      const errors = toFieldErrors(bad.error);
      expect(errors.name).toBe("Name is required");
      expect(errors.status).toBe("Choose a valid status");
    }
  });

  it("rejects empty update patches and computes minimal before/after diffs", () => {
    expect(updateProjectSchema.safeParse({}).success).toBe(false);

    const before = {
      name: "Atlas Billing",
      description: "Old scope",
      status: "active",
      ownerId: "user-1",
    };

    expect(diffProjectFields(before, { name: "Atlas Billing", status: "active" })).toEqual({});
    expect(
      diffProjectFields(before, { status: "paused", ownerId: null, description: "New scope" })
    ).toEqual({
      description: { before: "Old scope", after: "New scope" },
      status: { before: "active", after: "paused" },
      ownerId: { before: "user-1", after: null },
    });
  });

  it("coerces pagination defaults cleanly", () => {
    const parsed = projectListQuerySchema.parse({});
    expect(parsed).toEqual({
      search: "",
      status: "all",
      owner: "all",
      sortBy: "updatedAt",
      sortDir: "desc",
      page: 1,
      pageSize: 10,
    });
  });
});

describe("Dual-dialect database detection & portable sqlLikeContains", () => {
  it("detects sqlite vs pg from DATABASE_URL schemes", () => {
    expect(detectDbDialect("file:./data/app.db")).toBe("sqlite");
    expect(detectDbDialect(":memory:")).toBe("sqlite");
    expect(detectDbDialect("libsql://my-db.turso.io")).toBe("sqlite");
    expect(detectDbDialect("postgres://user:pass@localhost:5432/app")).toBe("pg");
    expect(detectDbDialect("postgresql://user:pass@db.neon.tech/neondb?sslmode=require")).toBe(
      "pg"
    );

    expect(getDbDialectLabel("sqlite")).toBe("SQLite");
    expect(getDbDialectLabel("pg")).toBe("PostgreSQL");
  });

  it("emits LIKE for SQLite and ILIKE for PostgreSQL with ESCAPE backslash", () => {
    const sqliteCompiled = new SQLiteSyncDialect().sqlToQuery(
      sqlLikeContains(sqliteProject.name, "50%_test", "sqlite")
    );
    expect(sqliteCompiled.sql).toContain("LIKE ?");
    expect(sqliteCompiled.sql).toContain("ESCAPE '\\'");
    expect(sqliteCompiled.params).toEqual(["%50\\%\\_test%"]);

    const pgCompiled = new PgDialect().sqlToQuery(
      sqlLikeContains(pgProject.name, "50%_test", "pg")
    );
    expect(pgCompiled.sql).toContain("ILIKE $1");
    expect(pgCompiled.sql).toContain("ESCAPE '\\'");
    expect(pgCompiled.params).toEqual(["%50\\%\\_test%"]);
  });
});
