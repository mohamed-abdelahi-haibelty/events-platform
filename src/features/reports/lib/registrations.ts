import { REPORTS } from "@/lib/config";

export type StatusSourceCount = {
  status: "confirmed" | "cancelled";
  source: "online" | "walk_in";
  count: number;
};

/** Registrations by status; online and walk-in split the confirmed ones. */
export type RegistrationTotals = {
  confirmed: number;
  cancelled: number;
  online: number;
  walkIn: number;
};

export function registrationTotals(rows: readonly StatusSourceCount[]): RegistrationTotals {
  const totals: RegistrationTotals = { confirmed: 0, cancelled: 0, online: 0, walkIn: 0 };
  for (const row of rows) {
    if (row.status === "cancelled") {
      totals.cancelled += row.count;
      continue;
    }
    totals.confirmed += row.count;
    if (row.source === "online") totals.online += row.count;
    else totals.walkIn += row.count;
  }
  return totals;
}

/** A calendar day (`yyyy-MM-dd`, in the event's time zone) and its count. */
export type DayCount = { date: string; count: number };

const DAY_MS = 86_400_000;
const dayStart = (date: string) => Date.parse(`${date}T00:00:00Z`);

/**
 * Days in order with the gaps filled with zero, so a chart's axis is true to time.
 * A span longer than `maxDays` keeps only the days that have registrations.
 */
export function fillDays(
  rows: readonly DayCount[],
  maxDays: number = REPORTS.maxSeriesDays,
): DayCount[] {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last) return [];
  const span = Math.round((dayStart(last.date) - dayStart(first.date)) / DAY_MS) + 1;
  if (span > maxDays) return sorted;
  const counts = new Map(sorted.map((row) => [row.date, row.count]));
  return Array.from({ length: span }, (_, index) => {
    const date = new Date(dayStart(first.date) + index * DAY_MS).toISOString().slice(0, 10);
    return { date, count: counts.get(date) ?? 0 };
  });
}
