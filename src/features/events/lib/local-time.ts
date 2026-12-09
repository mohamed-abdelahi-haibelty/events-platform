import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The instant a wall-clock date (`YYYY-MM-DD`) and time (`HH:mm`) denote in `timezone`,
 * or `null` when any part is impossible. Editors enter local times; storage is UTC.
 */
export function zonedInstant(date: string, time: string, timezone: string): Date | null {
  const day = DATE.exec(date);
  const clock = TIME.exec(time);
  if (!day || !clock || !isTimeZone(timezone)) return null;
  const [year, month, dayOfMonth] = [Number(day[1]), Number(day[2]), Number(day[3])];
  const instant = new TZDate(
    year,
    month - 1,
    dayOfMonth,
    Number(clock[1]),
    Number(clock[2]),
    timezone,
  );
  // Out-of-range parts roll over (30 February → 2 March): refuse instead.
  if (format(instant, "yyyy-MM-dd") !== date) return null;
  return new Date(instant.getTime());
}

/** The wall-clock date and time of `instant` in `timezone` (the editor's field values). */
export function localParts(instant: Date, timezone: string) {
  const zoned = new TZDate(instant, timezone);
  return { date: format(zoned, "yyyy-MM-dd"), time: format(zoned, "HH:mm") };
}

/** Whether `date` (`YYYY-MM-DD`) is a day before today in `timezone`. */
export function isPastDay(date: string, timezone: string, now = new Date()): boolean {
  return date !== "" && date < localParts(now, timezone).date;
}

/**
 * A suggested end (`HH:MM`): `minutes` after `start`, kept on the same day (23:55 at the
 * latest, the last five-minute step). Empty without a start, or when the start leaves no
 * later time that day.
 */
export function endTimeAfter(start: string, minutes: number): string {
  const match = /^(\d{2}):(\d{2})$/.exec(start);
  if (!match) return "";
  const from = Number(match[1]) * 60 + Number(match[2]);
  const end = Math.min(from + minutes, 23 * 60 + 55);
  if (end <= from) return "";
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}
