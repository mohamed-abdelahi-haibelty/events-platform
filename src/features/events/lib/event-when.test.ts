import { describe, expect, test } from "vitest";

import { isOngoing, spansSeveralDays } from "./event-when";

const event = (startsAt: string, endsAt: string, timezone = "Africa/Nouakchott") => ({
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
  timezone,
});

describe("spansSeveralDays", () => {
  test("an event within one local day is a single day", () => {
    expect(spansSeveralDays(event("2026-12-25T10:00Z", "2026-12-25T23:59Z"))).toBe(false);
  });

  test("a night that crosses midnight is one evening, up to 06:00", () => {
    expect(spansSeveralDays(event("2026-12-25T20:00Z", "2026-12-26T02:00Z"))).toBe(false);
    expect(spansSeveralDays(event("2026-12-25T20:00Z", "2026-12-26T06:00Z"))).toBe(false);
    expect(spansSeveralDays(event("2026-12-25T20:00Z", "2026-12-26T06:01Z"))).toBe(true);
  });

  test("a festival, or a full day ending early the next morning, spans several days", () => {
    expect(spansSeveralDays(event("2026-12-25T17:00Z", "2026-12-26T23:00Z"))).toBe(true);
    expect(spansSeveralDays(event("2026-12-25T17:00Z", "2026-12-27T02:00Z"))).toBe(true);
    expect(spansSeveralDays(event("2026-12-25T00:30Z", "2026-12-26T05:00Z"))).toBe(true);
  });

  test("days are counted in the event's own time zone", () => {
    // 20:00 to 23:30 UTC is 23:00 to 02:30 in Riyadh: one evening.
    expect(spansSeveralDays(event("2026-12-25T20:00Z", "2026-12-25T23:30Z", "Asia/Riyadh"))).toBe(
      false,
    );
    // 06:00 UTC to 22:00 UTC is 09:00 to 01:00 the next day in Riyadh.
    expect(spansSeveralDays(event("2026-12-25T06:00Z", "2026-12-25T22:00Z", "Asia/Riyadh"))).toBe(
      false,
    );
  });
});

describe("isOngoing", () => {
  const week = event("2026-12-14T09:00Z", "2026-12-20T18:00Z");
  test("from the first minute to the last, inclusive", () => {
    expect(isOngoing(week, new Date("2026-12-14T08:59Z"))).toBe(false);
    expect(isOngoing(week, week.startsAt)).toBe(true);
    expect(isOngoing(week, new Date("2026-12-15T12:00Z"))).toBe(true);
    expect(isOngoing(week, week.endsAt)).toBe(true);
    expect(isOngoing(week, new Date("2026-12-20T18:01Z"))).toBe(false);
  });
});
