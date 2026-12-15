import { TZDate } from "@date-fns/tz";
import { addDays, differenceInHours, startOfDay } from "date-fns";

type EventTimes = { startsAt: Date; endsAt: Date; timezone: string };

/** A night out may end after midnight: until this local hour it is still one evening. */
const EVENING_ENDS_AT_HOUR = 6;
const DAY_HOURS = 24;

/**
 * Whether people should read the event as several days. A concert from 20:00 to 02:00
 * touches two calendar dates but is one evening; a festival over two dates is not.
 */
export function spansSeveralDays({ startsAt, endsAt, timezone }: EventTimes): boolean {
  const firstDay = startOfDay(new TZDate(startsAt, timezone));
  const nextDay = addDays(firstDay, 1);
  if (endsAt < nextDay) return false;
  const eveningEnds = new TZDate(nextDay, timezone);
  eveningEnds.setHours(EVENING_ENDS_AT_HOUR);
  return endsAt > eveningEnds || differenceInHours(endsAt, startsAt) >= DAY_HOURS;
}

/** Taking place at `now`, first and last instants included. */
export function isOngoing({ startsAt, endsAt }: Omit<EventTimes, "timezone">, now: Date): boolean {
  return startsAt <= now && now <= endsAt;
}
