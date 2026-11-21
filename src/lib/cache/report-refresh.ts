import "server-only";

import { revalidateTag, updateTag } from "next/cache";

import type { Database } from "@/db";
import { REPORTS } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";

import { reportTag } from "./tags";

/**
 * A registration or a check-in of the event changed: expire its report, at most once a
 * minute per event (a `rate_limits` slot shared by all instances). Between expiries
 * the report's own lifetime (`REPORTS.cacheSeconds`) bounds how stale it is.
 * `updateTag` exists only in Server Actions; a route handler expires the tag instead.
 */
export async function refreshReport(
  db: Database,
  eventId: string,
  caller: "action" | "route" = "action",
) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const key = rateLimitKey("report", eventId, secret);
  const slot = await consumeRateLimit(db, key, 1, REPORTS.cacheSeconds);
  if (!slot.allowed) return;
  if (caller === "action") updateTag(reportTag(eventId));
  else revalidateTag(reportTag(eventId), { expire: 0 });
}
