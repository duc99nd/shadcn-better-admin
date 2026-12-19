import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { project, user } from "@/db/schema";
import { requireActiveSession, verifySameOrigin } from "@/lib/auth-guard";
import { canDeleteProjects, canEditProjects } from "@/lib/permissions";
import { diffProjectFields, updateProjectSchema } from "@/lib/projects";
import { projectSelection, serializeProject } from "@/lib/projects-query";

type RouteContext = { params: Promise<{ id: string }> };

async function findProject(id: string) {
  const [row] = await db
    .select(projectSelection)
    .from(project)
    .leftJoin(user, eq(project.ownerId, user.id))
    .where(eq(project.id, id))
    .limit(1);
  return row;
}

export async function PATCH(request: Request, context: RouteContext) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  if (!canEditProjects(guard.session.user.role)) {
    return NextResponse.json(
      { error: "Forbidden: you do not have permission to edit projects" },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = updateProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Validation failed",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const existing = await findProject(id);
  if (!existing) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  if (parsed.data.ownerId) {
    const [owner] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, parsed.data.ownerId))
      .limit(1);
    if (!owner) {
      return NextResponse.json({ error: "Selected owner does not exist" }, { status: 400 });
    }
  }

  const changes = diffProjectFields(existing, parsed.data);
  if (Object.keys(changes).length === 0) {
    // Nothing changed: no write, no audit noise.
    return NextResponse.json({ project: serializeProject(existing) });
  }

  await db
    .update(project)
    .set({
      ...(parsed.data.name !== undefined && { name: parsed.data.name }),
      ...(parsed.data.description !== undefined && { description: parsed.data.description }),
      ...(parsed.data.status !== undefined && { status: parsed.data.status }),
      ...(parsed.data.ownerId !== undefined && { ownerId: parsed.data.ownerId }),
      updatedAt: new Date(),
    })
    .where(eq(project.id, id));

  await guard.recordAudit(request, {
    action: "project.updated",
    category: "projects",
    severity: "info",
    targetType: "project",
    targetId: id,
    targetLabel: parsed.data.name ?? existing.name,
    metadata: { changes },
  });

  const updated = await findProject(id);
  return NextResponse.json({ project: updated ? serializeProject(updated) : null });
}

export async function DELETE(request: Request, context: RouteContext) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  if (!canDeleteProjects(guard.session.user.role)) {
    return NextResponse.json(
      { error: "Forbidden: administrator privileges required to delete projects" },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const existing = await findProject(id);
  if (!existing) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  await db.delete(project).where(eq(project.id, id));

  await guard.recordAudit(request, {
    action: "project.deleted",
    category: "projects",
    severity: "warning",
    targetType: "project",
    targetId: id,
    targetLabel: existing.name,
    metadata: {
      name: existing.name,
      status: existing.status,
      ownerId: existing.ownerId,
    },
  });

  return NextResponse.json({ id });
}
