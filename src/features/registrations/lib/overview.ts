import type { DayCount } from "@/features/reports/lib/registrations";

const DAY_MS = 86_400_000;
const dayStart = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** How many days the dashboard's "this week" line and its chart cover. */
export const OVERVIEW_WEEK_DAYS = 7;
export const OVERVIEW_CHART_DAYS = 10;

/**
 * Registrations made in the `span` calendar days ending on `today` (`yyyy-MM-dd` in the
 * event's time zone, today included).
 */
export function registeredInLastDays(
  days: readonly DayCount[],
  today: string,
  span: number = OVERVIEW_WEEK_DAYS,
): number {
  const end = dayStart(today);
  const start = end - (span - 1) * DAY_MS;
  return days
    .filter((day) => {
      const time = dayStart(day.date);
      return time >= start && time <= end;
    })
    .reduce((sum, day) => sum + day.count, 0);
}

/** The cancelled part (0–1) of every registration made; null before the first one. */
export function cancelledShare(confirmed: number, cancelled: number): number | null {
  const total = confirmed + cancelled;
  return total === 0 ? null : cancelled / total;
}

/** The days the dashboard chart draws: the last `count` of the (gap-filled) series. */
export function chartDays(
  days: readonly DayCount[],
  count: number = OVERVIEW_CHART_DAYS,
): DayCount[] {
  return days.slice(-count);
}
