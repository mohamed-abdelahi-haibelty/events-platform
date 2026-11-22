import { describe, expect, test } from "vitest";

import { fillDays, registrationTotals } from "./registrations";

describe("registrationTotals", () => {
  test("splits by status and, for confirmed ones, by source", () => {
    expect(
      registrationTotals([
        { status: "confirmed", source: "online", count: 7 },
        { status: "confirmed", source: "walk_in", count: 2 },
        { status: "cancelled", source: "online", count: 3 },
      ]),
    ).toEqual({ confirmed: 9, cancelled: 3, online: 7, walkIn: 2 });
  });

  test("is all zeros without registrations", () => {
    expect(registrationTotals([])).toEqual({ confirmed: 0, cancelled: 0, online: 0, walkIn: 0 });
  });
});

describe("fillDays", () => {
  test("sorts the days and fills the gaps with zero", () => {
    expect(
      fillDays([
        { date: "2026-11-03", count: 2 },
        { date: "2026-11-01", count: 1 },
      ]),
    ).toEqual([
      { date: "2026-11-01", count: 1 },
      { date: "2026-11-02", count: 0 },
      { date: "2026-11-03", count: 2 },
    ]);
  });

  test("crosses a month end", () => {
    expect(
      fillDays([
        { date: "2026-10-31", count: 1 },
        { date: "2026-11-01", count: 1 },
      ]).map((day) => day.date),
    ).toEqual(["2026-10-31", "2026-11-01"]);
  });

  test("keeps only the days with registrations when the span is too long to draw", () => {
    const rows = [
      { date: "2026-01-01", count: 1 },
      { date: "2026-12-31", count: 1 },
    ];
    expect(fillDays(rows, 30)).toEqual(rows);
  });

  test("is empty without registrations", () => {
    expect(fillDays([])).toEqual([]);
  });
});
