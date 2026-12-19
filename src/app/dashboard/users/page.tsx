import * as React from "react";
import type { Metadata } from "next";
import { getServerSession } from "@/lib/auth";
import { canManageUsers } from "@/lib/permissions";
import { UsersTableView } from "@/components/users/users-table-view";

export const metadata: Metadata = {
  title: "Users & RBAC",
};

export default async function UsersPage() {
  const session = await getServerSession();

  return (
    <React.Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-muted/40" />}>
      <UsersTableView
        currentUserId={session?.user.id ?? ""}
        canManage={canManageUsers(session?.user.role)}
        isImpersonating={Boolean(session?.session.impersonatedBy)}
      />
    </React.Suspense>
  );
}
