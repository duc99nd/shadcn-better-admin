import type { Metadata } from "next";
import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { passkey as passkeyTable, session as sessionTable } from "@/db/schema";
import { getServerSession } from "@/lib/auth";
import type { PasskeyListItem } from "@/components/settings/passkeys-card";
import {
  SecuritySettingsView,
  type ActiveSessionItem,
} from "@/components/settings/security-settings-view";

export const metadata: Metadata = {
  title: "Security & 2FA",
};

export default async function SecuritySettingsPage() {
  const activeSession = await getServerSession();
  const now = new Date();

  const [rows, passkeyRows] = activeSession
    ? await Promise.all([
        db
          .select({
            id: sessionTable.id,
            ipAddress: sessionTable.ipAddress,
            userAgent: sessionTable.userAgent,
            createdAt: sessionTable.createdAt,
            updatedAt: sessionTable.updatedAt,
            expiresAt: sessionTable.expiresAt,
          })
          .from(sessionTable)
          .where(
            and(eq(sessionTable.userId, activeSession.user.id), gt(sessionTable.expiresAt, now))
          )
          .orderBy(desc(sessionTable.updatedAt)),
        db
          .select({
            id: passkeyTable.id,
            name: passkeyTable.name,
            deviceType: passkeyTable.deviceType,
            backedUp: passkeyTable.backedUp,
            createdAt: passkeyTable.createdAt,
          })
          .from(passkeyTable)
          .where(eq(passkeyTable.userId, activeSession.user.id))
          .orderBy(desc(passkeyTable.createdAt)),
      ])
    : [[], []];

  const initialSessions: ActiveSessionItem[] = rows.map((row) => ({
    id: row.id,
    isCurrent: row.id === activeSession?.session.id,
    ipAddress: row.ipAddress,
    userAgent: row.userAgent,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  }));

  const initialPasskeys: PasskeyListItem[] = passkeyRows.map((row) => ({
    id: row.id,
    name: row.name,
    deviceType: row.deviceType,
    backedUp: row.backedUp,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  }));

  return (
    <SecuritySettingsView
      twoFactorEnabled={Boolean(activeSession?.user.twoFactorEnabled)}
      isImpersonating={Boolean(activeSession?.session.impersonatedBy)}
      initialSessions={initialSessions}
      initialPasskeys={initialPasskeys}
    />
  );
}
