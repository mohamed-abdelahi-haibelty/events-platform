import type { CheckInMethod } from "@/features/checkin/lib/decide";

/** Present over confirmed registrations; no value when nobody is registered. */
export function attendanceRate(present: number, confirmed: number): number | null {
  return confirmed > 0 ? present / confirmed : null;
}

/**
 * A rate as shown with whole percents: a few people out of many is "under 1 %", not
 * "0 %", and all but a few is "over 99 %", not "100 %". Exact 0 and 1 stay as they are.
 */
export function displayedRate(rate: number): { bound: "below" | "above" | null; value: number } {
  if (rate > 0 && rate < 0.01) return { bound: "below", value: 0.01 };
  if (rate > 0.99 && rate < 1) return { bound: "above", value: 0.99 };
  return { bound: null, value: rate };
}

export type ReportDay = { id: string; date: string };

export type AttendanceSummary = {
  /** People present on at least one day (once each, however many days). */
  unique: number;
  rate: number | null;
  days: { dayId: string; date: string; present: number; rate: number | null }[];
};

/** Attendance per event day and over the whole event. Duplicates never reach these counts. */
export function attendanceSummary({
  days,
  perDay,
  unique,
  confirmed,
}: {
  days: readonly ReportDay[];
  perDay: readonly { dayId: string; count: number }[];
  unique: number;
  confirmed: number;
}): AttendanceSummary {
  const counts = new Map(perDay.map((row) => [row.dayId, row.count]));
  return {
    unique,
    rate: attendanceRate(unique, confirmed),
    days: days.map((day) => {
      const present = counts.get(day.id) ?? 0;
      return { dayId: day.id, date: day.date, present, rate: attendanceRate(present, confirmed) };
    }),
  };
}

/** A local wall-clock hour in the event's time zone, `yyyy-MM-ddTHH`. */
export type HourCount = { dayId: string; hour: string; count: number };

export type DayHours = {
  dayId: string;
  date: string;
  hours: { hour: string; label: string; count: number }[];
};

const HOUR_MS = 3_600_000;
/** A day that runs past midnight still ends; this bounds the filled range. */
const MAX_HOURS = 48;
const hourStart = (hour: string) => Date.parse(`${hour}:00:00Z`);

/**
 * Check-ins by hour for each event day, from its first to its last checked-in hour
 * with the quiet hours as zero. Hours are wall-clock time in the event's zone and sort
 * by time, so a day that runs past midnight keeps 23:00 before 00:00.
 */
export function hourlyByDay(days: readonly ReportDay[], rows: readonly HourCount[]): DayHours[] {
  return days.map((day) => {
    const own = rows.filter((row) => row.dayId === day.id);
    const counts = new Map(own.map((row) => [row.hour, row.count]));
    const starts = own.map((row) => hourStart(row.hour)).sort((a, b) => a - b);
    const first = starts[0];
    const last = starts.at(-1);
    if (first === undefined || last === undefined)
      return { dayId: day.id, date: day.date, hours: [] };
    const length = Math.min((last - first) / HOUR_MS + 1, MAX_HOURS);
    const hours = Array.from({ length }, (_, index) => {
      const hour = new Date(first + index * HOUR_MS).toISOString().slice(0, 13);
      return { hour, label: `${hour.slice(11, 13)}:00`, count: counts.get(hour) ?? 0 };
    });
    return { dayId: day.id, date: day.date, hours };
  });
}

/** Check-ins by method; every method is present. */
export function methodTotals(
  rows: readonly { method: CheckInMethod; count: number }[],
): Record<CheckInMethod, number> {
  const totals: Record<CheckInMethod, number> = { qr: 0, manual: 0, walk_in: 0 };
  for (const row of rows) totals[row.method] += row.count;
  return totals;
}
