import * as React from "react";
import type { Metadata } from "next";
import { getServerSession } from "@/lib/auth";
import { canCreateProjects, canDeleteProjects, canEditProjects } from "@/lib/permissions";
import { ProjectsTableView } from "@/components/projects/projects-table-view";

export const metadata: Metadata = {
  title: "Projects",
};

export default async function ProjectsPage() {
  const session = await getServerSession();

  return (
    <React.Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-muted/40" />}>
      <ProjectsTableView
        currentUserId={session?.user.id ?? ""}
        canCreate={canCreateProjects(session?.user.role)}
        canEdit={canEditProjects(session?.user.role)}
        canDelete={canDeleteProjects(session?.user.role)}
      />
    </React.Suspense>
  );
}
