import { NextResponse } from "next/server";
import { db } from "@/db";
import { revokeApiKeyRecord } from "@/lib/api-keys";
import { requireNonImpersonatedSession, verifySameOrigin } from "@/lib/auth-guard";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function DELETE(request: Request, context: RouteContext) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireNonImpersonatedSession();
  if (!guard.ok) {
    return guard.response;
  }

  const { id } = await context.params;
  if (!id || id.length > 128) {
    return NextResponse.json({ error: "Invalid API key id" }, { status: 400 });
  }

  const result = await revokeApiKeyRecord(db, {
    keyId: id,
    userId: guard.session.user.id,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await guard.recordAudit(request, {
    action: "api_key.revoked",
    category: "security",
    severity: "warning",
    targetType: "api_key",
    targetId: result.key.id,
    targetLabel: result.key.name,
    metadata: {
      keyPrefix: result.key.keyPrefix,
    },
  });

  return NextResponse.json({
    revoked: true,
    id: result.key.id,
    revokedAt: result.revokedAt.toISOString(),
  });
}
