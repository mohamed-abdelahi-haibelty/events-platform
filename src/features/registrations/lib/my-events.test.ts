import { describe, expect, test } from "vitest";

import { encodeKeysetCursor } from "@/lib/keyset-cursor";

import {
  attendanceOf,
  canCancelRegistration,
  nextEventCountdown,
  parseMyEventsSearch,
  registrationBadge,
  showsAttendance,
} from "./my-events";

const now = new Date("2026-11-10T12:00Z");
const endsAt = new Date("2026-11-10T18:00Z");

describe("parseMyEventsSearch", () => {
  test("defaults to the upcoming tab from the start", () => {
    expect(parseMyEventsSearch({})).toEqual({ scope: "upcoming", cursor: null });
  });

  test("reads the past tab and a valid cursor", () => {
    const cursor = {
      at: "2026-11-01T10:00:00.000000Z",
      id: "0190b000-0000-7000-8000-000000000001",
    };
    expect(parseMyEventsSearch({ tab: "past", cursor: encodeKeysetCursor(cursor) })).toEqual({
      scope: "past",
      cursor,
    });
  });

  test("ignores an unknown tab and a malformed cursor", () => {
    expect(parseMyEventsSearch({ tab: ["soon", "past"], cursor: "%%%" })).toEqual({
      scope: "upcoming",
      cursor: null,
    });
  });
});

describe("canCancelRegistration", () => {
  const base = { status: "confirmed", eventStatus: "published", endsAt, now } as const;

  test("not once the person was checked in on some day", () => {
    expect(canCancelRegistration({ ...base, daysPresent: 1 })).toBe(false);
    expect(canCancelRegistration({ ...base, daysPresent: 0 })).toBe(true);
  });

  test("allows a confirmed registration until the event ends (inclusive)", () => {
    expect(canCancelRegistration(base)).toBe(true);
    expect(canCancelRegistration({ ...base, now: endsAt })).toBe(true);
  });

  test("refuses after the end, when cancelled, or when the event is cancelled", () => {
    expect(canCancelRegistration({ ...base, now: new Date(endsAt.getTime() + 1) })).toBe(false);
    expect(canCancelRegistration({ ...base, status: "cancelled" })).toBe(false);
    expect(canCancelRegistration({ ...base, eventStatus: "cancelled" })).toBe(false);
  });
});

describe("registrationBadge", () => {
  test("a cancelled registration, else a cancelled event, else confirmed", () => {
    expect(registrationBadge({ status: "cancelled", eventStatus: "cancelled" })).toBe("cancelled");
    expect(registrationBadge({ status: "confirmed", eventStatus: "cancelled" })).toBe(
      "event_cancelled",
    );
    expect(registrationBadge({ status: "confirmed", eventStatus: "published" })).toBe("confirmed");
  });
});

test("attendance is shown once the event has started", () => {
  expect(showsAttendance(new Date("2026-11-10T12:00Z"), now)).toBe(true);
  expect(showsAttendance(new Date("2026-11-10T12:00:01Z"), now)).toBe(false);
});

describe("nextEventCountdown", () => {
  test("counts calendar days in the event's time zone", () => {
    // 23:30 in Nouakchott is already 02:30 the next day in Riyadh.
    const late = new Date("2026-11-10T23:30Z");
    const start = new Date("2026-11-11T08:00Z");
    expect(nextEventCountdown(start, late, "Africa/Nouakchott")).toEqual({ kind: "days", days: 1 });
    expect(nextEventCountdown(start, late, "Asia/Riyadh")).toEqual({ kind: "days", days: 0 });
    expect(nextEventCountdown(new Date("2026-11-14T08:00Z"), now, "Africa/Nouakchott")).toEqual({
      kind: "days",
      days: 4,
    });
  });

  test("is ongoing once the event has started", () => {
    expect(nextEventCountdown(now, now, "Africa/Nouakchott")).toEqual({ kind: "ongoing" });
  });
});

describe("attendanceOf", () => {
  test("not checked in: unknown (nothing recorded yet)", () => {
    expect(attendanceOf(0, 1)).toEqual({ kind: "unknown" });
    expect(attendanceOf(0, 3)).toEqual({ kind: "unknown" });
  });

  test("a one-day event: present", () => {
    expect(attendanceOf(1, 1)).toEqual({ kind: "present" });
  });

  test("a multi-day event: present on some days out of all", () => {
    expect(attendanceOf(2, 3)).toEqual({ kind: "days", count: 2, total: 3 });
  });
});
