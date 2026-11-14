import { eventValidationSchema } from "../schemas";
import { deriveEventDays, getTodayInEventTimezone } from "./days";

export type EventIssue =
  | "invalid_input"
  | "paid_capacity_required"
  | "capacity_below_count"
  | "event_date_order"
  | "registration_after_end"
  | "registration_date_order"
  | "external_url_required"
  | "invalid_cta_url"
  | "invalid_timezone"
  | "duplicate_locale"
  | "event_days_mismatch"
  | "day_outside_event"
  | "day_date_order"
  | "day_local_date_mismatch";
/** Submission rules; issue codes are internal and get localized by the future editor. */
export function validateEvent(input: unknown): EventIssue[] {
  const parsed = eventValidationSchema.safeParse(input);
  if (!parsed.success) return ["invalid_input"];
  const e = parsed.data;
  const issues: EventIssue[] = [];
  if (e.entryType === "paid" && e.capacity === null) issues.push("paid_capacity_required");
  if (e.capacity !== null && e.registeredCount > e.capacity) issues.push("capacity_below_count");
  if (e.endsAt < e.startsAt) issues.push("event_date_order");
  if (e.registrationClosesAt && e.registrationClosesAt > e.endsAt)
    issues.push("registration_after_end");
  if (e.registrationOpensAt && e.registrationOpensAt > (e.registrationClosesAt ?? e.startsAt))
    issues.push("registration_date_order");
  if (e.ctaMode === "external_link" && !e.ctaUrl?.trim()) issues.push("external_url_required");
  if (e.ctaUrl?.trim()) {
    try {
      if (new URL(e.ctaUrl).protocol !== "https:") issues.push("invalid_cta_url");
    } catch {
      issues.push("invalid_cta_url");
    }
  }
  if (new Set(e.translations.map((t) => t.locale)).size !== e.translations.length)
    issues.push("duplicate_locale");
  try {
    getTodayInEventTimezone(e.timezone, e.startsAt);
  } catch {
    issues.push("invalid_timezone");
    return issues;
  }
  if (e.endsAt >= e.startsAt) {
    const expected = deriveEventDays(e.startsAt, e.endsAt, e.timezone).map((d) => d.dayDate);
    const actual = [...e.days.map((d) => d.dayDate)].sort();
    if (expected.length !== actual.length || expected.some((day, i) => day !== actual[i]))
      issues.push("event_days_mismatch");
  }
  for (const day of e.days) {
    if (day.endsAt < day.startsAt) issues.push("day_date_order");
    if (day.startsAt < e.startsAt || day.endsAt > e.endsAt) issues.push("day_outside_event");
    if (
      getTodayInEventTimezone(e.timezone, day.startsAt) !== day.dayDate ||
      getTodayInEventTimezone(e.timezone, day.endsAt) !== day.dayDate
    )
      issues.push("day_local_date_mismatch");
  }
  return [...new Set(issues)];
}
