import { describe, expect, it } from "vitest";
import { checkHealth } from "@/lib/health";

describe("Health readiness probe (/api/health)", () => {
  it("returns 200 ok with dialect metadata when the database query succeeds", async () => {
    const healthyDb = {
      select: () => ({
        from: () => ({
          limit: async () => [{ probe: 1 }],
        }),
      }),
    } as unknown as Parameters<typeof checkHealth>[0];

    const sqliteRes = await checkHealth(healthyDb, "sqlite");
    expect(sqliteRes.httpStatus).toBe(200);
    expect(sqliteRes.payload).toMatchObject({
      status: "ok",
      database: "ok",
      dialect: "sqlite",
    });
    expect(Number.isNaN(Date.parse(sqliteRes.payload.timestamp))).toBe(false);

    const pgRes = await checkHealth(healthyDb, "pg");
    expect(pgRes.httpStatus).toBe(200);
    expect(pgRes.payload.dialect).toBe("pg");
  });

  it("returns 503 degraded without leaking raw driver errors or credentials when DB fails", async () => {
    const brokenDb = {
      select: () => ({
        from: () => ({
          limit: async () => {
            throw new Error("password authentication failed for postgresql://secret:pass@db:5432");
          },
        }),
      }),
    } as unknown as Parameters<typeof checkHealth>[0];

    const res = await checkHealth(brokenDb, "pg");
    expect(res.httpStatus).toBe(503);
    expect(res.payload).toMatchObject({
      status: "degraded",
      database: "unavailable",
      dialect: "pg",
    });
    expect(JSON.stringify(res.payload)).not.toContain("secret");
    expect(JSON.stringify(res.payload)).not.toContain("authentication failed");
  });
});
