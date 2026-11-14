import { describe, expect, test } from "vitest";

import { resolveDateRange } from "./date-range";

const NOUAKCHOTT = "Africa/Nouakchott"; // UTC+0
const RIYADH = "Asia/Riyadh"; // UTC+3

describe("resolveDateRange", () => {
  test("no date filter is no range", () => {
    expect(resolveDateRange({ kind: "any" }, new Date("2026-11-18T09:00Z"), NOUAKCHOTT)).toBeNull();
  });

  test("today is the local calendar date of now", () => {
    expect(
      resolveDateRange(
        { kind: "preset", preset: "today" },
        new Date("2026-11-18T23:30Z"),
        NOUAKCHOTT,
      ),
    ).toEqual({ from: "2026-11-18", to: "2026-11-18" });
    // 23:30 UTC is already the next day in a UTC+3 zone.
    expect(
      resolveDateRange({ kind: "preset", preset: "today" }, new Date("2026-11-18T23:30Z"), RIYADH),
    ).toEqual({ from: "2026-11-19", to: "2026-11-19" });
  });

  test("this week runs from today to Sunday (weeks start on Monday)", () => {
    const thisWeek = { kind: "preset", preset: "this-week" } as const;
    expect(resolveDateRange(thisWeek, new Date("2026-11-18T09:00Z"), NOUAKCHOTT)).toEqual({
      from: "2026-11-18",
      to: "2026-11-22",
    });
    // On Sunday the week is just today; on Monday the full week.
    expect(resolveDateRange(thisWeek, new Date("2026-11-22T12:00Z"), NOUAKCHOTT)).toEqual({
      from: "2026-11-22",
      to: "2026-11-22",
    });
    expect(resolveDateRange(thisWeek, new Date("2026-11-23T00:00Z"), NOUAKCHOTT)).toEqual({
      from: "2026-11-23",
      to: "2026-11-29",
    });
  });

  test("this month runs from today to the last day of the month", () => {
    const thisMonth = { kind: "preset", preset: "this-month" } as const;
    expect(resolveDateRange(thisMonth, new Date("2026-11-18T09:00Z"), NOUAKCHOTT)).toEqual({
      from: "2026-11-18",
      to: "2026-11-30",
    });
    expect(resolveDateRange(thisMonth, new Date("2028-02-10T09:00Z"), NOUAKCHOTT)).toEqual({
      from: "2028-02-10",
      to: "2028-02-29",
    });
    // Last evening of the month in UTC is already next month in Riyadh.
    expect(resolveDateRange(thisMonth, new Date("2026-11-30T22:00Z"), RIYADH)).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  test("a custom range is passed through as local dates", () => {
    const now = new Date("2026-11-18T09:00Z");
    expect(
      resolveDateRange({ kind: "custom", from: "2026-12-01", to: "2026-12-10" }, now, NOUAKCHOTT),
    ).toEqual({ from: "2026-12-01", to: "2026-12-10" });
    expect(
      resolveDateRange({ kind: "custom", from: null, to: "2026-12-10" }, now, NOUAKCHOTT),
    ).toEqual({ from: null, to: "2026-12-10" });
  });
});
