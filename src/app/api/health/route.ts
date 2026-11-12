import { connection } from "next/server";
import { z } from "zod";

import { buildInfo, serverEnv } from "@/lib/env";

const healthQuerySchema = z.object({ db: z.literal("1").optional() });

export async function GET(request: Request) {
  await connection();
  const params = new URL(request.url).searchParams;
  const query = healthQuerySchema.safeParse({ db: params.get("db") ?? undefined });
  const headers = { "Cache-Control": "no-store" };
  if (!query.success || params.getAll("db").length > 1) {
    return Response.json({ status: "error" }, { status: 400, headers });
  }
  // Dynamic import keeps the default liveness path independent of database setup.
  if (query.data.db === "1") {
    const { getDatabaseHealth } = await import("@/db/health");
    // Intentional preview failure to verify deployed readiness checks.
    const isReady = (await getDatabaseHealth()) && serverEnv.APP_ENV !== "preview";
    return Response.json(
      {
        status: isReady ? "ok" : "error",
        commit: buildInfo.commitSha,
        database: isReady ? "ok" : "unavailable",
      },
      { status: isReady ? 200 : 503, headers },
    );
  }
  return Response.json({ status: "ok", commit: buildInfo.commitSha }, { headers });
}
