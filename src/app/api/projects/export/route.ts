import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { project, user } from "@/db/schema";
import { requireActiveSession } from "@/lib/auth-guard";
import { toCsv } from "@/lib/csv";
import { projectFilterSchema } from "@/lib/projects";
import { buildProjectOrderBy, buildProjectWhere, projectSelection } from "@/lib/projects-query";

export async function GET(request: Request) {
  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { searchParams } = new URL(request.url);
  const parsed = projectFilterSchema.safeParse({
    search: searchParams.get("search") ?? undefined,
    status: searchParams.get("status") ?? undefined,
    owner: searchParams.get("owner") ?? undefined,
    sortBy: searchParams.get("sortBy") ?? undefined,
    sortDir: searchParams.get("sortDir") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid export parameters" }, { status: 400 });
  }

  const rows = await db
    .select(projectSelection)
    .from(project)
    .leftJoin(user, eq(project.ownerId, user.id))
    .where(buildProjectWhere(parsed.data))
    .orderBy(...buildProjectOrderBy(parsed.data))
    .limit(5000);

  const csv = toCsv(
    ["ID", "Name", "Description", "Status", "Owner", "Owner Email", "Created At", "Updated At"],
    rows.map((row) => [
      row.id,
      row.name,
      row.description ?? "",
      row.status,
      row.ownerName ?? "",
      row.ownerEmail ?? "",
      row.createdAt.toISOString(),
      row.updatedAt.toISOString(),
    ])
  );

  const dateSlug = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="projects-${dateSlug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
