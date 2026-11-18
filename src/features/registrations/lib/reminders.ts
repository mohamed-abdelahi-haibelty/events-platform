import { tz } from "@date-fns/tz";
import { differenceInCalendarDays } from "date-fns";

import { REMINDERS } from "@/lib/config";

/** `d3`: three calendar days before the start date; `d1`: the day before. */
export const REMINDER_KINDS = ["d3", "d1"] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

type EventStatus = "draft" | "submitted" | "rejected" | "published" | "cancelled" | "archived";

/** Calendar days before the start date (in the event's zone) at which each kind is due. */
const REMINDER_DAYS: Record<ReminderKind, number> = { d3: 3, d1: 1 };

/**
 * Which reminders are due for an event at `now`. Days are calendar days in the event's
 * time zone, counted to its first day (a multi-day event is reminded once, before it
 * opens). Each kind stays due for `REMINDERS.catchUpDays` more days, so a missed daily
 * run still sends a useful reminder; the D-3 window closes before D-1 opens, so D-3 never
 * follows D-1. Nothing is due for an event that is not published or has started.
 * The outbox dedupe key makes "due on several runs" send once.
 */
export function dueReminders(
  event: { status: EventStatus; startsAt: Date; timeZone: string },
  now: Date,
): ReminderKind[] {
  if (event.status !== "published" || now.getTime() >= event.startsAt.getTime()) return [];
  const daysLeft = differenceInCalendarDays(event.startsAt, now, { in: tz(event.timeZone) });
  return REMINDER_KINDS.filter((kind) => {
    const day = REMINDER_DAYS[kind];
    return daysLeft <= day && daysLeft >= day - REMINDERS.catchUpDays;
  });
}
