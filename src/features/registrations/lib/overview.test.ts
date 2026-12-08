import { describe, expect, it } from "vitest";

import { cancelledShare, chartDays, overviewNextStep, registeredInLastDays } from "./overview";

describe("registeredInLastDays", () => {
  const days = [
    { date: "2026-11-05", count: 4 },
    { date: "2026-11-07", count: 2 },
    { date: "2026-11-08", count: 3 },
    { date: "2026-11-13", count: 5 },
    { date: "2026-11-14", count: 9 },
  ];

  it("adds the counts of the seven days ending today, today included", () => {
    // 7 to 13 November: 2 + 3 + 5.
    expect(registeredInLastDays(days, "2026-11-13")).toBe(10);
  });

  it("ignores days after today and before the window", () => {
    expect(registeredInLastDays(days, "2026-11-06")).toBe(4);
    expect(registeredInLastDays(days, "2026-12-01")).toBe(0);
  });

  it("is zero without registrations", () => {
    expect(registeredInLastDays([], "2026-11-13")).toBe(0);
  });

  it("works across a month boundary", () => {
    expect(
      registeredInLastDays(
        [
          { date: "2026-10-30", count: 1 },
          { date: "2026-11-02", count: 2 },
        ],
        "2026-11-03",
      ),
    ).toBe(1 + 2);
  });
});

describe("cancelledShare", () => {
  it("is the cancelled part of every registration made", () => {
    // 9 cancelled of 321 registrations (312 still confirmed).
    expect(cancelledShare(312, 9)).toBeCloseTo(9 / 321);
  });

  it("is zero when nobody cancelled and null when nobody registered", () => {
    expect(cancelledShare(12, 0)).toBe(0);
    expect(cancelledShare(0, 0)).toBeNull();
  });
});

describe("chartDays", () => {
  it("keeps the last ten days of the series, in order", () => {
    const days = Array.from({ length: 14 }, (_, index) => ({
      date: `2026-11-${String(index + 1).padStart(2, "0")}`,
      count: index,
    }));
    const shown = chartDays(days);
    expect(shown).toHaveLength(10);
    expect(shown[0]?.date).toBe("2026-11-05");
    expect(shown.at(-1)?.date).toBe("2026-11-14");
  });

  it("keeps a shorter series whole", () => {
    const days = [{ date: "2026-11-01", count: 3 }];
    expect(chartDays(days)).toEqual(days);
  });
});

describe("overviewNextStep", () => {
  const event = {
    status: "published" as const,
    // 14:00 in Dubai (UTC+4) on 20 November, until 23:00 there.
    startsAt: new Date("2026-11-20T10:00:00Z"),
    endsAt: new Date("2026-11-20T19:00:00Z"),
    timeZone: "Asia/Dubai",
  };

  it("before the event day, suggests sharing the event", () => {
    expect(overviewNextStep({ ...event, now: new Date("2026-11-19T19:59:00Z") })).toBe("share");
  });

  it("from the start of the event's local day until its end, leads with check-in", () => {
    // 00:01 on 20 November in Dubai is still 19 November in UTC.
    expect(overviewNextStep({ ...event, now: new Date("2026-11-19T20:01:00Z") })).toBe("check-in");
    expect(overviewNextStep({ ...event, now: new Date("2026-11-20T19:00:00Z") })).toBe("check-in");
  });

  it("once the event is over, points to the report", () => {
    expect(overviewNextStep({ ...event, now: new Date("2026-11-20T19:00:01Z") })).toBe("report");
  });

  it("suggests nothing for a cancelled event", () => {
    expect(
      overviewNextStep({ ...event, status: "cancelled", now: new Date("2026-11-19T12:00:00Z") }),
    ).toBeNull();
  });
});
