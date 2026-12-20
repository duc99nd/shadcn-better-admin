import type { Metadata } from "next";
import { db } from "@/db";
import { listUserApiKeys } from "@/lib/api-keys";
import { getServerSession } from "@/lib/auth";
import { normalizeRole } from "@/lib/permissions";
import { ApiKeysView } from "@/components/settings/api-keys-view";

export const metadata: Metadata = {
  title: "API Keys",
};

export default async function ApiKeysPage() {
  const activeSession = await getServerSession();
  const initialKeys = activeSession ? await listUserApiKeys(db, activeSession.user.id) : [];

  return (
    <ApiKeysView
      initialKeys={initialKeys}
      userRole={normalizeRole(activeSession?.user.role)}
      isImpersonating={Boolean(activeSession?.session.impersonatedBy)}
    />
  );
}
