import { z } from "zod";

import { LOCALES } from "../config";
import { isTelemetryRoute, type TelemetryRoute } from "../observability/route";

const pageShape = { route: z.custom<TelemetryRoute>(isTelemetryRoute), locale: z.enum(LOCALES) };

/** Only events implemented by the current product belong here; no free-text properties. */
export const eventSchemas = {
  profile_completed: z.strictObject({}),
  interests_saved: z.strictObject({ count: z.number().int().min(0).max(500) }),
  sign_in_started: z.strictObject({ locale: z.enum(LOCALES) }),
  sign_in_code_sent: z.strictObject({ locale: z.enum(LOCALES) }),
  sign_in_completed: z.strictObject({ locale: z.enum(LOCALES) }),
  $pageview: z.strictObject(pageShape),
  web_vital: z.strictObject({
    ...pageShape,
    name: z.enum(["CLS", "FCP", "INP", "LCP", "TTFB"]),
    value: z.number().finite().min(0).max(100_000_000),
    rating: z.enum(["good", "needs-improvement", "poor"]),
  }),
};

export type EventName = keyof typeof eventSchemas;
export type EventProperties<E extends EventName> = z.infer<(typeof eventSchemas)[E]>;
export type ExactEventProperties<E extends EventName, P extends EventProperties<E>> = P &
  Record<Exclude<keyof P, keyof EventProperties<E>>, never>;

export function parseEvent(event: unknown, properties: unknown) {
  if (typeof event !== "string" || !Object.hasOwn(eventSchemas, event)) return null;
  const name = event as EventName;
  const result = eventSchemas[name].safeParse(properties);
  return result.success ? { event: name, properties: result.data } : null;
}

export type AnalyticsEvent = NonNullable<ReturnType<typeof parseEvent>>;
