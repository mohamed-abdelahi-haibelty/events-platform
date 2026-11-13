import "server-only";

import { randomUUID } from "node:crypto";

import { after } from "next/server";

import { buildInfo, publicEnv, serverEnv } from "../env";
import { logger } from "../logger";
import {
  parseEvent,
  type EventName,
  type EventProperties,
  type ExactEventProperties,
} from "./events";

/** Call after enforcing a request's tracking preference. No request data is forwarded. */
export function trackServer<E extends EventName, P extends EventProperties<E>>(
  doNotTrack: string | null,
  event: E,
  properties: ExactEventProperties<E, P>,
): boolean {
  const parsed = parseEvent(event, properties);
  if (
    !parsed ||
    doNotTrack === "1" ||
    doNotTrack === "yes" ||
    !["preview", "production"].includes(serverEnv.APP_ENV) ||
    !publicEnv.NEXT_PUBLIC_POSTHOG_KEY ||
    !publicEnv.NEXT_PUBLIC_POSTHOG_HOST
  )
    return false;
  const payload = {
    api_key: publicEnv.NEXT_PUBLIC_POSTHOG_KEY,
    event: parsed.event,
    distinct_id: randomUUID(),
    properties: {
      ...parsed.properties,
      $process_person_profile: false,
      $geoip_disable: true,
      environment: serverEnv.APP_ENV,
      release: buildInfo.commitSha,
    },
  };
  after(async () => {
    try {
      const response = await fetch(new URL("/i/v0/e/", publicEnv.NEXT_PUBLIC_POSTHOG_HOST), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) logger.warn("analytics_delivery_failed", { status: response.status });
    } catch {
      logger.warn("analytics_delivery_failed");
    }
  });
  return true;
}
