/** The share of a free limit at which the weekly usage report flags a service. */
export const USAGE_WARNING_RATIO = 0.7;

export const USAGE_METRICS = [
  "neonCompute",
  "neonStorage",
  "cloudinaryCredits",
  "resendMonthly",
  "sentryErrors",
  "posthogEvents",
] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

/**
 * Plan limits per month, in the unit the report shows: CU-hours, GB, credits, emails,
 * accepted errors and events. Free plans except Resend (Pro: 50,000 emails a month, no
 * daily cap). Cloudinary's limit is replaced by the one its API reports. See
 * docs/performance.md.
 */
export const FREE_LIMITS: Record<UsageMetric, number> = {
  neonCompute: 100,
  neonStorage: 1,
  cloudinaryCredits: 25,
  resendMonthly: 50_000,
  sentryErrors: 5_000,
  posthogEvents: 1_000_000,
};

export type UsageReading = { metric: UsageMetric; used: number | null; limit: number };
export type UsageRow = UsageReading & {
  percent: number | null;
  status: "ok" | "warning" | "unavailable";
};

/** Each reading against its limit; services at or above 70% come first. */
export function assessUsage(readings: UsageReading[]): UsageRow[] {
  const rows = readings.map((reading): UsageRow => {
    if (reading.used === null) return { ...reading, percent: null, status: "unavailable" };
    const ratio = reading.used / reading.limit;
    return {
      ...reading,
      percent: Math.floor(ratio * 100),
      status: ratio >= USAGE_WARNING_RATIO ? "warning" : "ok",
    };
  });
  return [
    ...rows.filter((row) => row.status === "warning"),
    ...rows.filter((row) => row.status !== "warning"),
  ];
}

/** The report goes out with the Monday daily run (UTC). */
export function isUsageReportDay(now: Date): boolean {
  return now.getUTCDay() === 1;
}

/** ISO 8601 week, for example `2026-W48`: one report per administrator per week. */
export function isoWeekKey(now: Date): string {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  // The Thursday of this week decides the ISO year.
  day.setUTCDate(day.getUTCDate() + 3 - ((day.getUTCDay() + 6) % 7));
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.floor((day.getTime() - yearStart) / 86_400_000 / 7) + 1;
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
