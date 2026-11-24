import { connection } from "next/server";

import { isCronAuthorized } from "@/lib/authz/cron";
import { serverEnv } from "@/lib/env";

export const maxDuration = 300;
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  await connection();
  const authorization = request.headers.get("authorization");
  if (
    serverEnv.APP_ENV !== "production" ||
    !(
      isCronAuthorized(authorization, serverEnv.CRON_SECRET) ||
      isCronAuthorized(authorization, serverEnv.BACKUP_TRIGGER_SECRET)
    )
  )
    return Response.json({ ok: false }, { status: 401, headers });
  const [{ db }, { runWeeklyBackup }] = await Promise.all([
    import("@/db"),
    import("@/lib/backup/weekly"),
  ]);
  const result = await runWeeklyBackup(db);
  return Response.json(result, { status: result.ok ? 200 : 500, headers });
}
