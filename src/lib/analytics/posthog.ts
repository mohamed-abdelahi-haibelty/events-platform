import posthog, { type CaptureResult } from "posthog-js/dist/module.slim.no-external";

import { allowsAnalytics } from "./consent";
import { eventSchemas, parseEvent } from "./events";
import { setAnalyticsCapture } from "./track";

let initialized = false;
// Literal references are inlined at build time; `next.config.ts` validates them through
// `env.ts`, which stays out of this deferred browser chunk (see browser-bundle.test.ts).
const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY || undefined;
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || undefined;
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/** Remove SDK-added URLs, referrers, titles, campaign values and person properties. */
export function beforeSendAnalytics(event: CaptureResult | null): CaptureResult | null {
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

export function initializeAnalytics(): void {
  if (
    initialized ||
    !allowsAnalytics() ||
    !posthogKey ||
    !posthogHost ||
    !["preview", "production"].includes(process.env.NEXT_PUBLIC_APP_ENV ?? "")
  )
    return;
  posthog.init(posthogKey, {
    api_host: posthogHost,
    person_profiles: "identified_only",
    persistence: "memory",
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_performance: false,
    capture_exceptions: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_external_dependency_loading: true,
    advanced_disable_flags: true,
    remote_config_refresh_interval_ms: 0,
    respect_dnt: true,
    rageclick: false,
    before_send: beforeSendAnalytics,
  });
  initialized = true;
  setAnalyticsCapture(({ event, properties }) => {
    if (allowsAnalytics()) posthog.capture(event, properties);
  });
}
