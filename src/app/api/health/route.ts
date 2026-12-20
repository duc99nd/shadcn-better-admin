import { NextResponse } from "next/server";
import { db, dbDialect } from "@/db";
import { checkHealth } from "@/lib/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await checkHealth(db, dbDialect);
  return NextResponse.json(result.payload, {
    status: result.httpStatus,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
