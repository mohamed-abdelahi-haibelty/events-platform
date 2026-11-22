import { describe, expect, test } from "vitest";

import { averageAttendanceRate } from "./attendance-rate";

describe("averageAttendanceRate", () => {
  test("is the mean of each event's present ÷ confirmed, not a pooled ratio", () => {
    // 50/100 and 9/10: mean 0.7 (pooled would be 59/110 ≈ 0.54).
    expect(
      averageAttendanceRate([
        { present: 50, confirmed: 100 },
        { present: 9, confirmed: 10 },
      ]),
    ).toEqual({ rate: 0.7, events: 2 });
  });

  test("excludes events that recorded no attendance", () => {
    expect(
      averageAttendanceRate([
        { present: 0, confirmed: 40 },
        { present: 30, confirmed: 40 },
      ]),
    ).toEqual({ rate: 0.75, events: 1 });
  });

  test("excludes events without confirmed registrations instead of dividing by zero", () => {
    expect(averageAttendanceRate([{ present: 0, confirmed: 0 }])).toEqual({
      rate: null,
      events: 0,
    });
    expect(
      averageAttendanceRate([
        { present: 3, confirmed: 0 },
        { present: 1, confirmed: 4 },
      ]),
    ).toEqual({ rate: 0.25, events: 1 });
  });

  test("has no rate when no event qualifies", () => {
    expect(averageAttendanceRate([])).toEqual({ rate: null, events: 0 });
  });

  test("caps an event at 100 %", () => {
    expect(averageAttendanceRate([{ present: 12, confirmed: 10 }])).toEqual({
      rate: 1,
      events: 1,
    });
  });
});
