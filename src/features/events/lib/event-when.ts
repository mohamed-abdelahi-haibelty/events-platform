import { tzOffset } from "@date-fns/tz/tzOffset";

type EventTimes = { startsAt: Date; endsAt: Date; timezone: string };

/** A night out may end after midnight: until this local hour it is still one evening. */
const EVENING_ENDS_AT_HOUR = 6;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** The wall-clock time in `timezone`, as milliseconds. */
const localMs = (date: Date, timezone: string) =>
  date.getTime() + tzOffset(timezone, date) * 60_000;

/**
 * Whether people should read the event as several days. A concert from 20:00 to 02:00
 * touches two calendar dates but is one evening; a festival over two dates is not.
 * Plain arithmetic: a `TZDate` reads the current time, which prerendered pages refuse.
 */
export function spansSeveralDays({ startsAt, endsAt, timezone }: EventTimes): boolean {
  const nextDay = (Math.floor(localMs(startsAt, timezone) / DAY_MS) + 1) * DAY_MS;
  const end = localMs(endsAt, timezone);
  if (end < nextDay) return false;
  return (
    end > nextDay + EVENING_ENDS_AT_HOUR * HOUR_MS ||
    endsAt.getTime() - startsAt.getTime() >= DAY_MS
  );
}

/** Taking place at `now`, first and last instants included. */
export function isOngoing({ startsAt, endsAt }: Omit<EventTimes, "timezone">, now: Date): boolean {
  return startsAt <= now && now <= endsAt;
}
