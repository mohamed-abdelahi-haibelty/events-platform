import { describe, expect, test } from "vitest";
import { endTimeAfter, isPastDay, isTimeZone, localParts, zonedInstant } from "./local-time";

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

describe("isPastDay", () => {
  const now = new Date("2026-12-09T23:30:00Z"); // 23:30 in Nouakchott (UTC+0)
  test("a day before today in the event's zone is past", () => {
    expect(isPastDay("2026-12-08", "Africa/Nouakchott", now)).toBe(true);
  });
  test("today and later are not past", () => {
    expect(isPastDay("2026-12-09", "Africa/Nouakchott", now)).toBe(false);
    expect(isPastDay("2027-01-15", "Africa/Nouakchott", now)).toBe(false);
  });
  test("today is read in the event's zone, not the browser's", () => {
    // 23:30 UTC is already 10 December in Asia/Tokyo.
    expect(isPastDay("2026-12-09", "Asia/Tokyo", now)).toBe(true);
  });
  test("no date is never past", () => {
    expect(isPastDay("", "Africa/Nouakchott", now)).toBe(false);
  });
});

describe("endTimeAfter", () => {
  test("adds the minutes to a start time", () => {
    expect(endTimeAfter("10:00", 120)).toBe("12:00");
    expect(endTimeAfter("09:35", 120)).toBe("11:35");
  });
  test("ends at 23:55 at the latest, so a one-day event never ends before it starts", () => {
    expect(endTimeAfter("22:30", 120)).toBe("23:55");
    expect(endTimeAfter("23:55", 120)).toBe("");
  });
  test("no start, no end", () => {
    expect(endTimeAfter("", 120)).toBe("");
  });
});
