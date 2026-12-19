import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { db } from "@/db";
import { getServerSession } from "@/lib/auth";
import { isAdminRole } from "@/lib/permissions";
import { loadUserDetail } from "@/lib/user-recovery";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UserDetailView } from "@/components/users/user-detail-view";

export const metadata: Metadata = {
  title: "User Details",
};

interface UserDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function UserDetailPage({ params }: UserDetailPageProps) {
  const session = await getServerSession();
  if (!session) {
    redirect("/sign-in");
  }
  if (session.user.banned) {
    redirect("/sign-in?error=banned");
  }

  // Strictly admin-only: never query or render another account's sessions or recovery controls for non-admins.
  if (!isAdminRole(session.user.role)) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-[var(--status-danger-fg)]">
              <ShieldAlert className="h-5 w-5" />
              <CardTitle>Administrator access required</CardTitle>
            </div>
            <CardDescription>
              User detail inspection, session termination, and 2FA recovery controls are restricted
              to workspace administrators.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/users">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Users &amp; RBAC
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { id } = await params;
  const detail = await loadUserDetail(db, id);
  if (!detail) {
    notFound();
  }

  return (
    <UserDetailView
      initialData={detail}
      currentUserId={session.user.id}
      currentSessionId={session.session.id}
    />
  );
}
