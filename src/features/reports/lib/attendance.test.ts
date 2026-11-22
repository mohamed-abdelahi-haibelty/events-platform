import { describe, expect, test } from "vitest";

import { attendanceRate, attendanceSummary, hourlyByDay, methodTotals } from "./attendance";

const days = [
  { id: "d1", date: "2026-11-20" },
  { id: "d2", date: "2026-11-21" },
];

describe("attendanceRate", () => {
  test("is present over confirmed", () => {
    expect(attendanceRate(3, 4)).toBe(0.75);
  });

  test("has no value with zero registrations", () => {
    expect(attendanceRate(0, 0)).toBeNull();
  });
});

describe("attendanceSummary", () => {
  test("counts each day separately and unique attendees once over the event", () => {
    expect(
      attendanceSummary({
        days,
        perDay: [
          { dayId: "d1", count: 3 },
          { dayId: "d2", count: 2 },
        ],
        unique: 4,
        confirmed: 8,
      }),
    ).toEqual({
      unique: 4,
      rate: 0.5,
      days: [
        { dayId: "d1", date: "2026-11-20", present: 3, rate: 0.375 },
        { dayId: "d2", date: "2026-11-21", present: 2, rate: 0.25 },
      ],
    });
  });

  test("lists a day without check-ins as zero", () => {
    const summary = attendanceSummary({ days, perDay: [], unique: 0, confirmed: 0 });
    expect(summary.days.map((day) => [day.present, day.rate])).toEqual([
      [0, null],
      [0, null],
    ]);
    expect(summary.rate).toBeNull();
  });
});

describe("hourlyByDay", () => {
  test("fills the hours between the first and the last check-in of each day", () => {
    const [first, second] = hourlyByDay(days, [
      { dayId: "d1", hour: "2026-11-20T11", count: 2 },
      { dayId: "d1", hour: "2026-11-20T09", count: 5 },
    ]);
    expect(first?.hours).toEqual([
      { hour: "2026-11-20T09", label: "09:00", count: 5 },
      { hour: "2026-11-20T10", label: "10:00", count: 0 },
      { hour: "2026-11-20T11", label: "11:00", count: 2 },
    ]);
    expect(second?.hours).toEqual([]);
  });

  test("keeps a day that runs past local midnight in time order", () => {
    const [night] = hourlyByDay(
      [{ id: "d1", date: "2026-11-20" }],
      [
        { dayId: "d1", hour: "2026-11-21T00", count: 1 },
        { dayId: "d1", hour: "2026-11-20T23", count: 4 },
      ],
    );
    expect(night?.hours.map((hour) => hour.label)).toEqual(["23:00", "00:00"]);
  });
});

describe("methodTotals", () => {
  test("has every method, zero when unused", () => {
    expect(methodTotals([{ method: "qr", count: 4 }])).toEqual({ qr: 4, manual: 0, walk_in: 0 });
  });
});
