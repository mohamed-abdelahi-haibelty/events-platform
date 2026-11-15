import { allowsAnalytics } from "./consent";
import { eventSchemas, parseEvent } from "./events";
import { setAnalyticsCapture } from "./track";

/**
 * Browser transport for PostHog's public capture API (`POST /batch/`). The product only
 * sends closed, anonymous events (no autocapture, recordings, flags, surveys or people),
 * so a small client replaces the SDK, which cost ~45 kB gzip and a long main-thread task
 * after load on every public page.
 */
export type AnalyticsCapture = {
  uuid: string;
  event: string;
  properties: Record<string, unknown>;
  timestamp?: Date;
  [key: string]: unknown;
};

let initialized = false;
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
// Literal references are inlined at build time; `next.config.ts` validates them through
// `env.ts`, which stays out of this deferred browser chunk (see browser-bundle.test.ts).
const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY || undefined;
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || undefined;

/** Keep only declared properties and the fields PostHog needs; drop undeclared events. */
export function beforeSendAnalytics(event: AnalyticsCapture | null): AnalyticsCapture | null {
  if (!event || !allowsAnalytics()) return null;
  const schema = Object.hasOwn(eventSchemas, event.event)
    ? eventSchemas[event.event as keyof typeof eventSchemas]
    : null;
  if (!schema) return null;
  const keys = Object.keys(schema.shape);
  const props = Object.fromEntries(keys.map((key) => [key, event.properties[key]]));
  const parsed = parseEvent(event.event, props);
  const id = event.properties.distinct_id;
  if (!parsed || typeof id !== "string" || !UUID.test(id) || !UUID.test(event.uuid)) return null;
  return {
    uuid: event.uuid,
    event: parsed.event,
    ...(event.timestamp ? { timestamp: event.timestamp } : {}),
    properties: {
      ...parsed.properties,
      distinct_id: id,
      token: posthogKey,
      $process_person_profile: false,
      $geoip_disable: true,
      environment: process.env.NEXT_PUBLIC_APP_ENV,
      release: process.env.APP_COMMIT_SHA ?? "unknown",
    },
  };
}

function send(event: AnalyticsCapture, host: string, key: string): void {
  // text/plain keeps this a simple CORS request (no preflight), and keepalive lets the
  // last Web Vitals report finish while the page unloads. Failures are ignored.
  void fetch(new URL("/batch/", host), {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({ api_key: key, batch: [event] }),
    keepalive: true,
    credentials: "omit",
  }).catch(() => {
    console.warn("analytics_unavailable");
  });
}

export function initializeAnalytics(): void {
  if (
    initialized ||
    !allowsAnalytics() ||
    !posthogKey ||
    !posthogHost ||
    !["preview", "production"].includes(process.env.NEXT_PUBLIC_APP_ENV ?? "")
  )
    return;
  initialized = true;
  // Anonymous identity for this document only: no cookie or storage.
  const distinctId = crypto.randomUUID();
  setAnalyticsCapture(({ event, properties }) => {
    const result = beforeSendAnalytics({
      uuid: crypto.randomUUID(),
      event,
      properties: { ...properties, distinct_id: distinctId },
      timestamp: new Date(),
    });
    if (result) send(result, posthogHost, posthogKey);
  });
}
