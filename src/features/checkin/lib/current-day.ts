import { getTodayInEventTimezone } from "@/features/events/lib/days";

/** One day of an event, as stored in `event_days`. */
export type CheckInDay = { id: string; dayDate: string; startsAt: Date; endsAt: Date };

/**
 * Which event day is "today" for check-in, in the event's time zone:
 * - the day whose hours contain `now` (a day running past midnight stays today);
 * - otherwise the day with today's local date (before doors open, after they close);
 * - otherwise none: `not_event_day`, with the nearest day as the selector's suggestion.
 */
export type TodayResolution =
  { kind: "day"; day: CheckInDay } | { kind: "not_event_day"; nearest: CheckInDay | null };

export function resolveToday(
  days: readonly CheckInDay[],
  timeZone: string,
  now: Date,
): TodayResolution {
  const at = now.getTime();
  const open = days
    .filter((day) => day.startsAt.getTime() <= at && at <= day.endsAt.getTime())
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0];
  if (open) return { kind: "day", day: open };
  const today = getTodayInEventTimezone(timeZone, now);
  const sameDate = days.find((day) => day.dayDate === today);
  if (sameDate) return { kind: "day", day: sameDate };
  const distance = (day: CheckInDay) =>
    Math.min(Math.abs(day.startsAt.getTime() - at), Math.abs(day.endsAt.getTime() - at));
  const nearest = [...days].sort((a, b) => distance(a) - distance(b))[0] ?? null;
  return { kind: "not_event_day", nearest };
}

/**
 * The day a check-in applies to. Without an override it must be today; an organizer
 * correcting records picks any day of the event explicitly (`override`). A day of
 * another event is never accepted.
 */
export type DayChoice =
  | { kind: "day"; day: CheckInDay; isToday: boolean }
  | { kind: "not_event_day" }
  | { kind: "unknown_day" };

export function chooseCheckInDay({
  days,
  timeZone,
  now,
  requestedDayId,
  override,
}: {
  days: readonly CheckInDay[];
  timeZone: string;
  now: Date;
  requestedDayId: string;
  override: boolean;
}): DayChoice {
  const requested = days.find((day) => day.id === requestedDayId);
  if (!requested) return { kind: "unknown_day" };
  const today = resolveToday(days, timeZone, now);
  const isToday = today.kind === "day" && today.day.id === requested.id;
  if (isToday || override) return { kind: "day", day: requested, isToday };
  return { kind: "not_event_day" };
}
