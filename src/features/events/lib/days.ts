import { TZDate } from "@date-fns/tz";
import { addDays, format, startOfDay } from "date-fns";
import type { z } from "zod";
import type { eventDaySchema } from "../schemas";

export function getTodayInEventTimezone(timezone: string, now: Date): string {
  return format(new TZDate(now, timezone), "yyyy-MM-dd");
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
