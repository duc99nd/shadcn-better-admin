import type { Metadata } from "next";
import { getServerSession } from "@/lib/auth";
import { normalizeRole } from "@/lib/permissions";
import { ProfileSettingsView } from "@/components/settings/profile-settings-view";

export const metadata: Metadata = {
  title: "Profile & Preferences",
};

export default async function ProfileSettingsPage() {
  const session = await getServerSession();

  return (
    <ProfileSettingsView
      initialProfile={{
        name: session?.user.name ?? "",
        email: session?.user.email ?? "",
        image: session?.user.image ?? null,
        role: normalizeRole(session?.user.role),
        createdAt: session?.user.createdAt
          ? new Date(session.user.createdAt).toISOString()
          : new Date().toISOString(),
      }}
    />
  );
}
