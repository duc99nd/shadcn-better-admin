import { NextResponse } from "next/server";
import { db } from "@/db";
import { createApiKeySchema } from "@/lib/api-key-constants";
import { createUserApiKey, listUserApiKeys } from "@/lib/api-keys";
import {
  requireActiveSession,
  requireNonImpersonatedSession,
  verifySameOrigin,
} from "@/lib/auth-guard";

export async function GET() {
  const guard = await requireActiveSession();
  if (!guard.ok) {
    return guard.response;
  }

  const apiKeys = await listUserApiKeys(db, guard.session.user.id);
  return NextResponse.json({ apiKeys });
}

export async function POST(request: Request) {
  const originCheck = verifySameOrigin(request);
  if (!originCheck.ok) {
    return originCheck.response;
  }

  const guard = await requireNonImpersonatedSession();
  if (!guard.ok) {
    return guard.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = createApiKeySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Validation failed",
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const result = await createUserApiKey(db, {
    userId: guard.session.user.id,
    name: parsed.data.name,
    scopes: parsed.data.scopes,
    expiresIn: parsed.data.expiresIn,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  await guard.recordAudit(request, {
    action: "api_key.created",
    category: "security",
    severity: "info",
    targetType: "api_key",
    targetId: result.item.id,
    targetLabel: result.item.name,
    metadata: {
      keyPrefix: result.item.keyPrefix,
      scopes: result.item.scopes,
      expiresAt: result.item.expiresAt,
    },
  });

  // `rawKey` is returned ONCE at creation time and never stored or retrievable again.
  return NextResponse.json(
    {
      apiKey: result.item,
      rawKey: result.rawKey,
    },
    { status: 201 }
  );
}
