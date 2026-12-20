import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { asc, count, eq } from "drizzle-orm";
import { db } from "@/db";
import { project, user } from "@/db/schema";
import { authenticateApiKey, hasBearerAuthorization } from "@/lib/api-keys";
import { extractRequestContext, recordAuditLog } from "@/lib/audit";
import { requireActiveSession, verifySameOrigin } from "@/lib/auth-guard";
import { canCreateProjects } from "@/lib/permissions";
import {
  createProjectSchema,
  PROJECT_STATUSES,
  projectListQuerySchema,
  type ProjectStatus,
} from "@/lib/projects";
import {
  buildProjectOrderBy,
  buildProjectWhere,
  projectSelection,
  serializeProject,
} from "@/lib/projects-query";

export async function GET(request: Request) {
  // Support scoped Bearer API keys (`projects:read`) alongside cookie sessions.
  if (hasBearerAuthorization(request)) {
    const apiKeyAuth = await authenticateApiKey(db, request, "projects:read");
    if (!apiKeyAuth.ok) {
      return NextResponse.json({ error: apiKeyAuth.error }, { status: apiKeyAuth.status });
    }
  } else {
    // Every signed-in role may read projects (RBAC: viewer = read).
    const guard = await requireActiveSession();
    if (!guard.ok) {
      return guard.response;
    }
  }

  const { searchParams } = new URL(request.url);
  const parsed = projectListQuerySchema.safeParse({
    search: searchParams.get("search") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    owner: searchParams.get("owner") ?? undefined,
    sortBy: searchParams.get("sortBy") ?? undefined,
    sortDir: searchParams.get("sortDir") ?? undefined,
    page: searchParams.get("page") ?? undefined,
    pageSize: searchParams.get("pageSize") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid query parameters", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { page, pageSize, ...filters } = parsed.data;
  const whereClause = buildProjectWhere(filters);

  const [[totalRow], rows, statusRows, ownerRows] = await Promise.all([
    db.select({ value: count() }).from(project).where(whereClause),
    db
      .select(projectSelection)
      .from(project)
      .leftJoin(user, eq(project.ownerId, user.id))
      .where(whereClause)
      .orderBy(...buildProjectOrderBy(filters))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.select({ status: project.status, value: count() }).from(project).groupBy(project.status),
    // Assignable owners for the filter and the create/edit dialog.
    db
      .select({ id: user.id, name: user.name, email: user.email })
      .from(user)
      .orderBy(asc(user.name), asc(user.id)),
  ]);

  const total = totalRow?.value ?? 0;
  const byStatus = Object.fromEntries(PROJECT_STATUSES.map((status) => [status, 0])) as Record<
    ProjectStatus,
    number
  >;
  for (const row of statusRows) {
    byStatus[row.status] = row.value;
  }

  return NextResponse.json({
    projects: rows.map(serializeProject),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    stats: {
      total: PROJECT_STATUSES.reduce((sum, status) => sum + byStatus[status], 0),
      ...byStatus,
    },
    owners: ownerRows,
  });
}

export async function POST(request: Request) {
  let actorUserId: string;
  let recordCreateAudit: (
    id: string,
    payload: { name: string; status: ProjectStatus; ownerId: string | null }
  ) => Promise<void>;

  if (hasBearerAuthorization(request)) {
    // Bearer token requests do not rely on ambient browser cookies, so CSRF origin checks
    // do not apply; instead enforce SHA-256 key verification, scope, and owner RBAC ceiling.
    const apiKeyAuth = await authenticateApiKey(db, request, "projects:write");
    if (!apiKeyAuth.ok) {
      return NextResponse.json({ error: apiKeyAuth.error }, { status: apiKeyAuth.status });
    }
    if (!canCreateProjects(apiKeyAuth.user.role)) {
      return NextResponse.json(
        { error: "Forbidden: API key owner role does not have permission to create projects" },
        { status: 403 }
      );
    }
    actorUserId = apiKeyAuth.user.id;
    recordCreateAudit = async (id, payload) => {
      const { ipAddress, userAgent } = extractRequestContext(request.headers);
      await recordAuditLog({
        action: "project.created",
        category: "projects",
        severity: "info",
        actorId: apiKeyAuth.user.id,
        actorEmail: apiKeyAuth.user.email,
        actorName: apiKeyAuth.user.name,
        targetType: "project",
        targetId: id,
        targetLabel: payload.name,
        ipAddress,
        userAgent,
        metadata: {
          name: payload.name,
          status: payload.status,
          ownerId: payload.ownerId,
          authMethod: "api_key",
          apiKeyId: apiKeyAuth.apiKey.id,
          apiKeyPrefix: apiKeyAuth.apiKey.keyPrefix,
        },
      });
    };
  } else {
    const originCheck = verifySameOrigin(request);
    if (!originCheck.ok) {
      return originCheck.response;
    }

    const guard = await requireActiveSession();
    if (!guard.ok) {
      return guard.response;
    }

    if (!canCreateProjects(guard.session.user.role)) {
      return NextResponse.json(
        { error: "Forbidden: you do not have permission to create projects" },
        { status: 403 }
      );
    }

    actorUserId = guard.session.user.id;
    recordCreateAudit = async (id, payload) => {
      await guard.recordAudit(request, {
        action: "project.created",
        category: "projects",
        severity: "info",
        targetType: "project",
        targetId: id,
        targetLabel: payload.name,
        metadata: {
          name: payload.name,
          status: payload.status,
          ownerId: payload.ownerId,
        },
      });
    };
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Validation failed",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const ownerId = parsed.data.ownerId === undefined ? actorUserId : parsed.data.ownerId;
  if (ownerId !== null) {
    const [owner] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, ownerId))
      .limit(1);
    if (!owner) {
      return NextResponse.json({ error: "Selected owner does not exist" }, { status: 400 });
    }
  }

  const id = crypto.randomUUID();
  const now = new Date();
  await db.insert(project).values({
    id,
    name: parsed.data.name,
    description: parsed.data.description ?? null,
    status: parsed.data.status,
    ownerId,
    createdAt: now,
    updatedAt: now,
  });

  await recordCreateAudit(id, {
    name: parsed.data.name,
    status: parsed.data.status,
    ownerId,
  });

  const [created] = await db
    .select(projectSelection)
    .from(project)
    .leftJoin(user, eq(project.ownerId, user.id))
    .where(eq(project.id, id))
    .limit(1);

  return NextResponse.json(
    { project: created ? serializeProject(created) : null },
    { status: 201 }
  );
}
