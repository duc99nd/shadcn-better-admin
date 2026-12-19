import { and, count, eq, notInArray } from "drizzle-orm";
import type { db } from "@/db";
import { user } from "@/db/schema";

type DbOrTransaction = Pick<typeof db, "select">;

export class LastAdminError extends Error {
  constructor(
    message = "Cannot demote or suspend the last active administrator. Assign another active admin first."
  ) {
    super(message);
    this.name = "LastAdminError";
  }
}

/**
 * Verifies inside a database transaction that at least one active (non-banned)
 * administrator will remain after excluding `excludedUserIds`.
 */
export async function assertAdminsRemain(
  tx: DbOrTransaction,
  excludedUserIds: readonly string[]
): Promise<void> {
  const conditions = [eq(user.role, "admin"), eq(user.banned, false)];
  if (excludedUserIds.length > 0) {
    conditions.push(notInArray(user.id, [...excludedUserIds]));
  }

  const [row] = await tx
    .select({ remaining: count() })
    .from(user)
    .where(and(...conditions));

  if ((row?.remaining ?? 0) < 1) {
    throw new LastAdminError();
  }
}
