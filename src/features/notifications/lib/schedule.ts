import { TZDate, tz } from "@date-fns/tz";
import { differenceInCalendarDays } from "date-fns";

import { PUSH } from "@/lib/config";

type EventStatus = "draft" | "submitted" | "rejected" | "published" | "cancelled" | "archived";

/**
 * The day push due for an event at the daily run: `event_day` on its start date,
 * `reminder_d1` the day before (calendar days in the event's time zone), else none.
 * Nothing for an event that is not published or has started.
 */
export function dueDayPush(
  event: { status: EventStatus; startsAt: Date; timeZone: string },
  now: Date,
): "event_day" | "reminder_d1" | null {
  if (event.status !== "published" || now.getTime() >= event.startsAt.getTime()) return null;
  const daysLeft = differenceInCalendarDays(event.startsAt, now, { in: tz(event.timeZone) });
  if (daysLeft === 0) return "event_day";
  if (daysLeft === 1) return "reminder_d1";
  return null;
}

/**
 * On the "for you" weekday (Thursday), the coming weekend: Friday 00:00 to Monday 00:00
 * local, and a key naming it (one push per weekend). Null on any other day.
 */
export function forYouWeekend(
  now: Date,
  timeZone: string,
): { from: Date; to: Date; key: string } | null {
  const local = new TZDate(now, timeZone);
  if (local.getDay() !== PUSH.forYouWeekday) return null;
  const friday = new TZDate(local.getFullYear(), local.getMonth(), local.getDate() + 1, timeZone);
  const monday = new TZDate(local.getFullYear(), local.getMonth(), local.getDate() + 4, timeZone);
  const key = [
    friday.getFullYear(),
    String(friday.getMonth() + 1).padStart(2, "0"),
    String(friday.getDate()).padStart(2, "0"),
  ].join("-");
  return { from: new Date(friday.getTime()), to: new Date(monday.getTime()), key };
}
