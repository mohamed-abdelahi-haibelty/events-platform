import { describe, expect, it } from "vitest";

import { assessUsage, isUsageReportDay, isoWeekKey, USAGE_WARNING_RATIO } from "./thresholds";

describe("assessUsage", () => {
  it("warns from 70% of a free limit", () => {
    expect(USAGE_WARNING_RATIO).toBe(0.7);
    const rows = assessUsage([
      { metric: "resendMonthly", used: 2_099, limit: 3_000 },
      { metric: "neonCompute", used: 70, limit: 100 },
      { metric: "cloudinaryCredits", used: 26, limit: 25 },
    ]);
    expect(rows.map(({ metric, status, percent }) => [metric, status, percent])).toEqual([
      ["neonCompute", "warning", 70],
      ["cloudinaryCredits", "warning", 104],
      ["resendMonthly", "ok", 69],
    ]);
  });

  it("marks a reading that could not be collected as unavailable", () => {
    const [row] = assessUsage([{ metric: "sentryErrors", used: null, limit: 5_000 }]);
    expect(row).toEqual({
      metric: "sentryErrors",
      used: null,
      limit: 5_000,
      percent: null,
      status: "unavailable",
    });
  });

  it("orders warnings first and keeps the given order otherwise", () => {
    const rows = assessUsage([
      { metric: "neonCompute", used: 10, limit: 100 },
      { metric: "posthogEvents", used: null, limit: 1_000_000 },
      { metric: "neonStorage", used: 0.9, limit: 1 },
    ]);
    expect(rows.map(({ metric }) => metric)).toEqual([
      "neonStorage",
      "neonCompute",
      "posthogEvents",
    ]);
  });
});

describe("weekly schedule", () => {
  it("runs on Mondays (UTC) only", () => {
    expect(isUsageReportDay(new Date("2026-11-23T08:00:00Z"))).toBe(true);
    expect(isUsageReportDay(new Date("2026-11-24T08:00:00Z"))).toBe(false);
    expect(isUsageReportDay(new Date("2026-11-22T23:59:59Z"))).toBe(false);
  });

  it("keys one report per ISO week", () => {
    expect(isoWeekKey(new Date("2026-11-23T08:00:00Z"))).toBe("2026-W48");
    expect(isoWeekKey(new Date("2026-11-29T23:00:00Z"))).toBe("2026-W48");
    expect(isoWeekKey(new Date("2027-01-01T08:00:00Z"))).toBe("2026-W53");
    expect(isoWeekKey(new Date("2027-01-04T08:00:00Z"))).toBe("2027-W01");
  });
});
