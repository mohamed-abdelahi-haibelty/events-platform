import { TZDate } from "@date-fns/tz";
import { addDays, format, startOfDay } from "date-fns";
import type { z } from "zod";
import type { eventDaySchema } from "../schemas";
import { localParts, zonedInstant } from "./local-time";

export function getTodayInEventTimezone(timezone: string, now: Date): string {
  return format(new TZDate(now, timezone), "yyyy-MM-dd");
}
export type DayInput = {
  /** Local calendar date (`YYYY-MM-DD`) of the entry being edited. */
  date: string;
  label?: string | null;
  /** Local `HH:mm`; both or neither. */
  start?: string | null;
  end?: string | null;
};
export type BuiltDay = { dayDate: string; startsAt: Date; endsAt: Date; label: string | null };

const DAY_MS = 86_400_000;

/**
 * The editor's day list (O11): one entry per local date of the event. A day's default
 * hours are the event's daily hours (its start time to its end time) when those make a
 * range, otherwise the whole day clipped to the event. Edited hours and labels apply to
 * the entry with the same date. `invalid` lists the indexes of `inputs` whose hours are
 * impossible or outside the event; it is empty when the event spans too many days.
 */
export function buildEventDays(
  startsAt: Date,
  endsAt: Date,
  timezone: string,
  inputs: readonly DayInput[],
  maxDays = Number.POSITIVE_INFINITY,
): { ok: true; days: BuiltDay[] } | { ok: false; invalid: number[] } {
  if (endsAt.getTime() - startsAt.getTime() > maxDays * DAY_MS) return { ok: false, invalid: [] };
  const derived = deriveEventDays(startsAt, endsAt, timezone);
  if (derived.length > maxDays) return { ok: false, invalid: [] };
  const first = localParts(startsAt, timezone);
  const last = localParts(endsAt, timezone);
  const daily = derived.length > 1 && first.time < last.time;
  const invalid: number[] = [];
  const edits = new Map(inputs.map((input, index) => [input.date, { input, index }]));
  const days = derived.map((day): BuiltDay => {
    const edit = edits.get(day.dayDate);
    const label = edit?.input.label?.trim() || null;
    let range = daily
      ? {
          startsAt: zonedInstant(day.dayDate, first.time, timezone) ?? day.startsAt,
          endsAt: zonedInstant(day.dayDate, last.time, timezone) ?? day.endsAt,
        }
      : { startsAt: day.startsAt, endsAt: day.endsAt };
    if (edit?.input.start && edit.input.end) {
      const start = zonedInstant(day.dayDate, edit.input.start, timezone);
      const end = zonedInstant(day.dayDate, edit.input.end, timezone);
      if (!start || !end || end < start || start < startsAt || end > endsAt)
        invalid.push(edit.index);
      else range = { startsAt: start, endsAt: end };
    }
    return { dayDate: day.dayDate, ...range, label };
  });
  return invalid.length ? { ok: false, invalid } : { ok: true, days };
}

/** Inclusive date range; hours are clipped to each local date and the event's endpoints. */
export function deriveEventDays(
  startsAt: Date,
  endsAt: Date,
  timezone: string,
): z.infer<typeof eventDaySchema>[] {
  if (
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(endsAt.getTime()) ||
    endsAt < startsAt
  )
    throw new RangeError("Invalid event range");
  // Validate before entering a loop: an invalid zone must never produce an empty range.
  getTodayInEventTimezone(timezone, startsAt);
  const result: z.infer<typeof eventDaySchema>[] = [];
  for (
    let day = startOfDay(new TZDate(startsAt, timezone));
    day.getTime() <= endsAt.getTime();
    day = addDays(day, 1)
  ) {
    result.push({
      dayDate: format(day, "yyyy-MM-dd"),
      startsAt: new Date(Math.max(day.getTime(), startsAt.getTime())),
      endsAt: new Date(Math.min(addDays(day, 1).getTime() - 1, endsAt.getTime())),
    });
  }
  return result;
}
