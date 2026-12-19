import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user as userTable, userPreference } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import { normalizeRole } from "@/lib/permissions";
import { AdminShell, type DisplayDensity } from "@/components/shell/admin-shell";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerSession();
  if (!session) {
    redirect("/sign-in");
  }

  if (session.user.banned) {
    redirect("/sign-in?error=banned");
  }

  const impersonatedById = session.session.impersonatedBy ?? null;
  let impersonatedByEmail: string | null = null;
  if (impersonatedById) {
    const [adminActor] = await db
      .select({ email: userTable.email })
      .from(userTable)
      .where(eq(userTable.id, impersonatedById))
      .limit(1);
    impersonatedByEmail = adminActor?.email ?? null;
  }

  const [pref] = await db
    .select({ density: userPreference.density })
    .from(userPreference)
    .where(eq(userPreference.userId, session.user.id))
    .limit(1);

  const initialDensity: DisplayDensity = pref?.density === "compact" ? "compact" : "comfortable";

  const cookieStore = await cookies();
  const initialSidebarCollapsed = cookieStore.get("sba_sidebar_collapsed")?.value === "1";

  return (
    <AdminShell
      user={{
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        image: session.user.image ?? null,
        role: normalizeRole(session.user.role),
        twoFactorEnabled: Boolean(session.user.twoFactorEnabled),
      }}
      impersonation={
        impersonatedById
          ? {
              impersonatedById,
              impersonatedByEmail,
            }
          : null
      }
      initialDensity={initialDensity}
      initialSidebarCollapsed={initialSidebarCollapsed}
    >
      {children}
    </AdminShell>
  );
}
