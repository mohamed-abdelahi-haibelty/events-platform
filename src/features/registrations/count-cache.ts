import "server-only";

import { updateTag } from "next/cache";

import type { Database } from "@/db";
import { eventCountTag } from "@/lib/cache/tags";
import { REGISTRATION } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";

/**
 * A registration or cancellation committed: expire the event's public registered
 * count, at most once a minute per event (a busy event would otherwise refresh it on
 * every registration). The throttle is a `rate_limits` slot shared by all instances;
 * between refreshes the count's short cache lifetime bounds how stale it is.
 */
export async function refreshRegisteredCount(db: Database, eventId: string) {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const key = rateLimitKey("event-count", eventId, secret);
  const slot = await consumeRateLimit(db, key, 1, REGISTRATION.countRefreshSeconds);
  if (slot.allowed) updateTag(eventCountTag(eventId));
}
