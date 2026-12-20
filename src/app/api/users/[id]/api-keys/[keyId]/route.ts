import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import { revokeApiKeyRecord } from "@/lib/api-keys";
import { requireAdminSession, verifySameOrigin } from "@/lib/auth-guard";

interface RouteContext {
  params: Promise<{ id: string; keyId: string }>;
}

export async function DELETE(request: Request, context: RouteContext) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireAdminSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { id, keyId } = await context.params;
  if (!id || !keyId || id.length > 128 || keyId.length > 128) {
    return NextResponse.json({ error: "Invalid user or API key id" }, { status: 400 });
  }

  const [targetUser] = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);

  if (!targetUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const result = await revokeApiKeyRecord(db, {
    keyId,
    userId: targetUser.id,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await guard.recordAudit(request, {
    action: "api_key.revoked_by_admin",
    category: "users",
    severity: "warning",
    targetType: "user",
    targetId: targetUser.id,
    targetLabel: targetUser.email,
    metadata: {
      apiKeyId: result.key.id,
      apiKeyName: result.key.name,
      keyPrefix: result.key.keyPrefix,
    },
  });

  return NextResponse.json({
    revoked: true,
    id: result.key.id,
    revokedAt: result.revokedAt.toISOString(),
  });
}
