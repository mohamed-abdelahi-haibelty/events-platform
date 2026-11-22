import { describe, expect, test } from "vitest";

import { dateSeries, weekStart } from "./series";

describe("dateSeries", () => {
  test("fills every day of the range with zero where nothing happened", () => {
    expect(dateSeries([{ date: "2026-11-21", count: 4 }], "2026-11-20", "2026-11-22", 1)).toEqual([
      { date: "2026-11-20", count: 0 },
      { date: "2026-11-21", count: 4 },
      { date: "2026-11-22", count: 0 },
    ]);
  });

  test("steps by week from the first week's Monday", () => {
    expect(dateSeries([{ date: "2026-11-09", count: 2 }], "2026-11-02", "2026-11-16", 7)).toEqual([
      { date: "2026-11-02", count: 0 },
      { date: "2026-11-09", count: 2 },
      { date: "2026-11-16", count: 0 },
    ]);
  });
});

describe("weekStart", () => {
  test("is the Monday of the week, Sunday included", () => {
    expect(weekStart("2026-11-22")).toBe("2026-11-16");
    expect(weekStart("2026-11-16")).toBe("2026-11-16");
  });
});
