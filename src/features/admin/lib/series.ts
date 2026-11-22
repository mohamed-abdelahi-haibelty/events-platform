export type SeriesPoint = { date: string; count: number };

const DAY_MS = 86_400_000;
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Every step from `from` to `to` (ISO dates, inclusive), each with its count or zero, so
 * a trend's axis is true to time. `stepDays` is 1 for days, 7 for weeks (`from` is then
 * the first week's start, as the query grouped it).
 */
export function dateSeries(
  rows: readonly SeriesPoint[],
  from: string,
  to: string,
  stepDays: number,
): SeriesPoint[] {
  const counts = new Map(rows.map((row) => [row.date, row.count]));
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  const points: SeriesPoint[] = [];
  for (let at = start; at <= end; at += stepDays * DAY_MS) {
    const date = toDay(at);
    points.push({ date, count: counts.get(date) ?? 0 });
  }
  return points;
}

/** The Monday starting the ISO week of `date` (YYYY-MM-DD). */
export function weekStart(date: string): string {
  const at = Date.parse(`${date}T00:00:00Z`);
  const weekday = (new Date(at).getUTCDay() + 6) % 7;
  return toDay(at - weekday * DAY_MS);
}
