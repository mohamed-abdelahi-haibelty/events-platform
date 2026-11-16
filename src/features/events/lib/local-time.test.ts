import { describe, expect, test } from "vitest";
import { isTimeZone, localParts, zonedInstant } from "./local-time";

describe("zonedInstant", () => {
  test("reads a wall-clock date and time in the event's zone", () => {
    expect(zonedInstant("2026-11-28", "16:00", "Africa/Nouakchott")?.toISOString()).toBe(
      "2026-11-28T16:00:00.000Z",
    );
    expect(zonedInstant("2026-07-01", "09:30", "Europe/Paris")?.toISOString()).toBe(
      "2026-07-01T07:30:00.000Z",
    );
  });
  test("refuses impossible dates, times and zones", () => {
    expect(zonedInstant("2026-02-30", "10:00", "Africa/Nouakchott")).toBeNull();
    expect(zonedInstant("2026-02-10", "24:30", "Africa/Nouakchott")).toBeNull();
    expect(zonedInstant("2026-02-10", "", "Africa/Nouakchott")).toBeNull();
    expect(zonedInstant("2026-02-10", "10:00", "Mars/Olympus")).toBeNull();
  });
});

test("localParts is the inverse in the event's zone", () => {
  expect(localParts(new Date("2026-07-01T22:30:00Z"), "Europe/Paris")).toEqual({
    date: "2026-07-02",
    time: "00:30",
  });
});

test("isTimeZone accepts IANA names only", () => {
  expect(isTimeZone("Africa/Nouakchott")).toBe(true);
  expect(isTimeZone("Nowhere/City")).toBe(false);
});
