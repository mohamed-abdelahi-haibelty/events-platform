import { TZDate } from "@date-fns/tz";
import { endOfMonth, endOfWeek, format } from "date-fns";

export const CALENDAR_DATE_PRESETS = ["today", "this-week", "this-month"] as const;
export type CalendarDatePreset = (typeof CALENDAR_DATE_PRESETS)[number];

export type CalendarDate =
  | { kind: "any" }
  | { kind: "preset"; preset: CalendarDatePreset }
  /** At least one bound is set; `from <= to` when both are. */
  | { kind: "custom"; from: string | null; to: string | null };

/** Inclusive local calendar dates (`YYYY-MM-DD`); a null bound is open. */
export type LocalDateRange = { from: string | null; to: string | null };

const DAY = "yyyy-MM-dd";

/**
 * The local dates a date filter covers. Presets start today, as seen in `timeZone`;
 * the query compares them with each event's own local dates. Weeks start on Monday.
 */
export function resolveDateRange(
  date: CalendarDate,
  now: Date,
  timeZone: string,
): LocalDateRange | null {
  switch (date.kind) {
    case "any":
      return null;
    case "custom":
      return { from: date.from, to: date.to };
    case "preset": {
      const today = new TZDate(now, timeZone);
      const from = format(today, DAY);
      switch (date.preset) {
        case "today":
          return { from, to: from };
        case "this-week":
          return { from, to: format(endOfWeek(today, { weekStartsOn: 1 }), DAY) };
        case "this-month":
          return { from, to: format(endOfMonth(today), DAY) };
        default: {
          const exhaustive: never = date.preset;
          return exhaustive;
        }
      }
    }
    default: {
      const exhaustive: never = date;
      return exhaustive;
    }
  }
}
