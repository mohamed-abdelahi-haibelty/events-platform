import { connection } from "next/server";

import { buildInfo } from "@/lib/env";

export async function GET() {
  // Run at request time: a liveness check must not be served from a prerendered response.
  await connection();
  return Response.json(
    { status: "ok", commit: buildInfo.commitSha },
    { headers: { "Cache-Control": "no-store" } },
  );
}
