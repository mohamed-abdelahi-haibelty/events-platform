import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

import { isOngoing, spansSeveralDays } from "./event-when";

type EventTimes = { startsAt: Date; endsAt: Date; timezone: string };

type Options = {
  locale: Locale;
  /** Request time; without it an event is never shown as under way. */
  now?: Date;
  /** The "under way" sentences of the catalogue. */
  ongoing: { untilDay: (day: string) => string; untilTime: (time: string) => string };
};

export type WhenLabels = {
  /** The date tile: the day ("25"), or the days of one month ("14–20"), and the month. */
  day: string;
  month: string;
  /** Beside a date tile, so without repeating it: "vendredi · 17:00", "14–20 déc. · 09:00". */
  beside: string;
  /** On its own: "ven. 25 déc. · 17:00", "14–20 déc. · 09:00". */
  alone: string;
  /** In full, for assistive technology: "vendredi 25 décembre 2026, 17:00". */
  full: string;
  severalDays: boolean;
  ongoing: boolean;
};

/** An event ending at midnight ends on the day before, not on the one just starting. */
const lastInstant = (endsAt: Date) => new Date(endsAt.getTime() - 1);

/** When an event takes place, in its own time zone, as short texts for cards and lists. */
export function whenLabels(event: EventTimes, { locale, now, ongoing: text }: Options): WhenLabels {
  const format = getAppFormatter({ locale, timeZone: event.timezone });
  const severalDays = spansSeveralDays(event);
  const ongoing = now ? isOngoing(event, now) : false;
  const last = lastInstant(event.endsAt);
  const time = format.dateTime(event.startsAt, "eventTime");
  const month = format.dateTime(event.startsAt, "eventMonthShort");
  const firstDay = format.dateTime(event.startsAt, "eventDayNumber");
  const base = { month, severalDays, ongoing };

  if (severalDays) {
    const sameMonth =
      format.dateTime(event.startsAt, "eventMonthYear") === format.dateTime(last, "eventMonthYear");
    const range = format.dateTimeRange(event.startsAt, last, "eventDayMonth");
    const line = ongoing
      ? text.untilDay(format.dateTime(last, "eventDayMonth"))
      : `${range} · ${time}`;
    return {
      ...base,
      day: sameMonth ? `${firstDay}–${format.dateTime(last, "eventDayNumber")}` : firstDay,
      beside: line,
      alone: line,
      full: format.dateTimeRange(event.startsAt, last, "eventDate"),
    };
  }
  const until = ongoing ? text.untilTime(format.dateTime(event.endsAt, "eventTime")) : null;
  return {
    ...base,
    day: firstDay,
    beside: until ?? `${format.dateTime(event.startsAt, "weekdayLong")} · ${time}`,
    alone: until ?? `${format.dateTime(event.startsAt, "cardDate")} · ${time}`,
    full: `${format.dateTime(event.startsAt, "eventDate")}, ${time}`,
  };
}
