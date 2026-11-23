// zod/mini keeps the deferred analytics chunk small (see browser-bundle.test.ts).
import * as z from "zod/mini";

import { LOCALES } from "../config";
import { isTelemetryRoute, type TelemetryRoute } from "../observability/route";
import { INSTALL_TRIGGERS, INSTALL_VARIANTS } from "../pwa/install-events";
import { PUSH_CATEGORIES, PUSH_PROMPT_SOURCES } from "../push/categories";

/** Why a registration was refused, as reported to analytics. */
export const REGISTRATION_FAILURE_CODES = [
  "EVENT_FULL",
  "REGISTRATION_NOT_OPEN",
  "REGISTRATION_CLOSED",
  "EVENT_CANCELLED",
  "NOT_FOUND",
  "PROFILE_INCOMPLETE",
  "CONFLICT",
  "VALIDATION_FAILED",
  "RATE_LIMITED",
] as const;
export type RegistrationFailureCode = (typeof REGISTRATION_FAILURE_CODES)[number];

const pageShape = { route: z.custom<TelemetryRoute>(isTelemetryRoute), locale: z.enum(LOCALES) };

/** Only events implemented by the current product belong here; no free-text properties. */
export const eventSchemas = {
  profile_completed: z.strictObject({}),
  interests_saved: z.strictObject({ count: z.int().check(z.minimum(0), z.maximum(500)) }),
  sign_in_started: z.strictObject({ locale: z.enum(LOCALES) }),
  sign_in_code_sent: z.strictObject({ locale: z.enum(LOCALES) }),
  sign_in_completed: z.strictObject({ locale: z.enum(LOCALES) }),
  /** Filter names only; never the chosen values. */
  events_filtered: z.strictObject({
    filters: z.array(z.enum(["domain", "type", "city", "date", "sponsors"])).check(z.maxLength(5)),
  }),
  event_card_clicked: z.strictObject({
    source: z.enum(["home", "calendar", "for_you"]),
    position: z.int().check(z.minimum(0), z.maximum(1000)),
  }),
  /** Event page analytics: channel or method names only; never the event or the reader. */
  event_viewed: z.strictObject({}),
  event_shared: z.strictObject({
    channel: z.enum(["native", "whatsapp", "copy", "telegram", "facebook", "x", "email", "qr"]),
  }),
  event_added_to_calendar: z.strictObject({ method: z.enum(["ics", "google", "outlook"]) }),
  organizer_website_clicked: z.strictObject({ source: z.enum(["event", "organizer"]) }),
  /** Organizer applications: whether it is a resubmission, never what was entered. */
  organizer_application_started: z.strictObject({}),
  organizer_application_submitted: z.strictObject({ resubmission: z.boolean() }),
  /** Event authoring: how the draft started and whether it was sent again, nothing typed. */
  event_draft_created: z.strictObject({ duplicate: z.boolean() }),
  event_submitted: z.strictObject({ resubmission: z.boolean() }),
  /** Registration outcomes: the refusal code only, never the event, answers or person. */
  registration_started: z.strictObject({}),
  registration_profile_completed: z.strictObject({}),
  registration_submitted: z.strictObject({}),
  registration_completed: z.strictObject({}),
  registration_failed: z.strictObject({ code: z.enum(REGISTRATION_FAILURE_CODES) }),
  registration_cancelled: z.strictObject({}),
  install_offer_shown: z.strictObject({
    variant: z.enum(INSTALL_VARIANTS),
    trigger: z.enum(INSTALL_TRIGGERS),
  }),
  install_offer_accepted: z.strictObject({}),
  install_offer_dismissed: z.strictObject({}),
  app_installed: z.strictObject({}),
  app_launched_standalone: z.strictObject({}),
  /** Web push: where the sheet was offered and the category; never the person or event. */
  push_prompt_shown: z.strictObject({ source: z.enum(PUSH_PROMPT_SOURCES) }),
  push_prompt_accepted: z.strictObject({ source: z.enum(PUSH_PROMPT_SOURCES) }),
  push_prompt_dismissed: z.strictObject({ source: z.enum(PUSH_PROMPT_SOURCES) }),
  push_permission_denied: z.strictObject({ source: z.enum(PUSH_PROMPT_SOURCES) }),
  push_sent: z.strictObject({
    category: z.enum(PUSH_CATEGORIES),
    count: z.int().check(z.minimum(1), z.maximum(100_000)),
  }),
  push_clicked: z.strictObject({ category: z.enum(PUSH_CATEGORIES) }),
  /** The account's "My events" list, by tab. */
  my_events_viewed: z.strictObject({ tab: z.enum(["upcoming", "past"]) }),
  /** The organizer's registrant list and exports: the format and a row-count bucket only. */
  registrants_viewed: z.strictObject({}),
  registrants_exported: z.strictObject({
    format: z.enum(["xlsx", "csv"]),
    rows: z.enum(["0", "1-50", "51-500", "501-5000", "5001+"]),
  }),
  /** The organizer's participation report and its exports: the format only. */
  report_viewed: z.strictObject({}),
  report_exported: z.strictObject({ format: z.enum(["xlsx", "pdf"]) }),
  /** The sponsor contact form: opened, and sent (no event, sponsor or message). */
  sponsor_inquiry_opened: z.strictObject({}),
  sponsor_inquiry_submitted: z.strictObject({}),
  /** An organizer asks the agency for help: the kind only (no organizer, event or text). */
  support_request_created: z.strictObject({
    kind: z.enum(["communication", "organization", "sponsorship"]),
  }),
  /** On-site check-in by the organizer: no person, event or count. */
  checkin_manual: z.strictObject({}),
  walkin_registered: z.strictObject({}),
  scan_result: z.strictObject({ outcome: z.enum(["valid", "already_used", "invalid"]) }),
  /** Paid options: the option name only (no event, organizer or amount). */
  option_requested: z.strictObject({ option: z.enum(["qr_scan", "custom_card"]) }),
  option_quote_accepted: z.strictObject({ option: z.enum(["qr_scan", "custom_card"]) }),
  option_activated: z.strictObject({ option: z.enum(["qr_scan", "custom_card"]) }),
  $pageview: z.strictObject(pageShape),
  web_vital: z.strictObject({
    ...pageShape,
    name: z.enum(["CLS", "FCP", "INP", "LCP", "TTFB"]),
    value: z.number().check(z.minimum(0), z.maximum(100_000_000)),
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
