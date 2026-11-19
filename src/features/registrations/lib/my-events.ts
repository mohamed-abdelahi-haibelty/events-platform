import { tz } from "@date-fns/tz";
import { differenceInCalendarDays } from "date-fns";
import { z } from "zod";

import { type KeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";

/**
 * The participant's "My events": two tabs. An event stays upcoming until the end of its
 * last day in its own time zone (`lastDayEnd`, the same instant the card turns `past`).
 */
export const MY_EVENTS_SCOPES = ["upcoming", "past"] as const;
export type MyEventsScope = (typeof MY_EVENTS_SCOPES)[number];

const searchSchema = z.object({
  tab: z.enum(MY_EVENTS_SCOPES).catch("upcoming"),
  cursor: z.string().max(200).optional().catch(undefined),
});

/** The page's search parameters; anything unknown or malformed falls back to the default. */
export function parseMyEventsSearch(raw: Record<string, string | string[] | undefined>): {
  scope: MyEventsScope;
  cursor: KeysetCursor | null;
} {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const parsed = searchSchema.parse({ tab: first(raw.tab), cursor: first(raw.cursor) });
  return { scope: parsed.tab, cursor: parseKeysetCursor(parsed.cursor) };
}

/** Cancelling is refused once the event has ended (the service applies the same rule). */
export function hasEnded(endsAt: Date, now: Date): boolean {
  return now.getTime() > endsAt.getTime();
}

type RegistrationStatus = "confirmed" | "cancelled";
type EventStatus = "draft" | "submitted" | "rejected" | "published" | "cancelled" | "archived";

/**
 * Whether the list and the card offer "Cancel": a confirmed registration of an event
 * that is neither cancelled nor over, and not checked in on any day (`daysPresent`,
 * when the caller knows it; the server refuses it anyway).
 */
export function canCancelRegistration(input: {
  status: RegistrationStatus;
  eventStatus: EventStatus;
  endsAt: Date;
  now: Date;
  daysPresent?: number;
}): boolean {
  return (
    input.status === "confirmed" &&
    (input.daysPresent ?? 0) === 0 &&
    input.eventStatus !== "cancelled" &&
    !hasEnded(input.endsAt, input.now)
  );
}

/** The registration status shown on a list item; a cancelled event outranks a confirmation. */
export type RegistrationBadge = "confirmed" | "cancelled" | "event_cancelled";

export function registrationBadge(input: {
  status: RegistrationStatus;
  eventStatus: EventStatus;
}): RegistrationBadge {
  if (input.status === "cancelled") return "cancelled";
  return input.eventStatus === "cancelled" ? "event_cancelled" : "confirmed";
}

/** What "My events" says of attendance: from the days checked in and the event's days. */
export type Attendance =
  { kind: "unknown" } | { kind: "present" } | { kind: "days"; count: number; total: number };

export function attendanceOf(daysPresent: number, dayCount: number): Attendance {
  if (daysPresent <= 0) return { kind: "unknown" };
  return dayCount <= 1
    ? { kind: "present" }
    : { kind: "days", count: daysPresent, total: dayCount };
}

/** Attendance is shown for events that have started (ongoing or past). */
export function showsAttendance(startsAt: Date, now: Date): boolean {
  return now.getTime() >= startsAt.getTime();
}

/**
 * The "next event" countdown: calendar days from today to the start, both in the
 * event's time zone (0 = today, 1 = tomorrow), or `ongoing` once it has started.
 */
export function nextEventCountdown(
  startsAt: Date,
  now: Date,
  timeZone: string,
): { kind: "ongoing" } | { kind: "days"; days: number } {
  if (showsAttendance(startsAt, now)) return { kind: "ongoing" };
  return { kind: "days", days: differenceInCalendarDays(startsAt, now, { in: tz(timeZone) }) };
}
