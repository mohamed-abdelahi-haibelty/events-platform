import { expect, test } from "vitest";
import { deriveEventDays, getTodayInEventTimezone } from "./days";
test("single day preserves exact instants", () => {
  const start = new Date("2026-11-20T10:00Z");
  const end = new Date("2026-11-20T18:00Z");
  expect(deriveEventDays(start, end, "Africa/Nouakchott")).toEqual([
    { dayDate: "2026-11-20", startsAt: start, endsAt: end },
  ]);
});
test("local midnight splits a UTC range and today uses the event timezone", () => {
  const start = new Date("2026-11-20T22:00Z");
  const end = new Date("2026-11-21T00:30Z");
  const days = deriveEventDays(start, end, "Asia/Riyadh");
  expect(days.map((d) => d.dayDate)).toEqual(["2026-11-21"]);
  expect(getTodayInEventTimezone("Asia/Riyadh", start)).toBe("2026-11-21");
  expect(getTodayInEventTimezone("America/New_York", new Date("2026-11-20T02:00Z"))).toBe(
    "2026-11-19",
  );
});
test("multi-day range clips first/last, including endpoint midnight", () => {
  const days = deriveEventDays(new Date("2026-11-20T22:00Z"), new Date("2026-11-22T00:00Z"), "UTC");
  expect(days.map((d) => d.dayDate)).toEqual(["2026-11-20", "2026-11-21", "2026-11-22"]);
  expect(days[0]?.endsAt.toISOString()).toBe("2026-11-20T23:59:59.999Z");
  expect(days[1]?.startsAt.toISOString()).toBe("2026-11-21T00:00:00.000Z");
  expect(days[2]?.startsAt).toEqual(days[2]?.endsAt);
});
test("calendar-day arithmetic handles DST, rather than adding 24 hours", () => {
  const days = deriveEventDays(
    new Date("2026-03-07T17:00Z"),
    new Date("2026-03-09T16:00Z"),
    "America/New_York",
  );
  expect(days).toHaveLength(3);
  expect(days[1]?.startsAt.toISOString()).toBe("2026-03-08T05:00:00.000Z");
  expect(days[1]?.endsAt.toISOString()).toBe("2026-03-09T03:59:59.999Z");
});
for (const [start, end, zone] of [
  ["invalid", "2026-11-20", "UTC"],
  ["2026-11-22", "2026-11-20", "UTC"],
  ["2026-11-20", "2026-11-22", "invalid"],
])
  test(`reject invalid range ${start} ${zone}`, () =>
    expect(() =>
      deriveEventDays(new Date(start ?? ""), new Date(end ?? ""), zone ?? ""),
    ).toThrow());
