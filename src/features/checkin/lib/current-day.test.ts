import { describe, expect, test } from "vitest";

import { deriveEventDays } from "@/features/events/lib/days";

import { chooseCheckInDay, resolveToday, type CheckInDay } from "./current-day";

const withIds = (days: Omit<CheckInDay, "id">[]): CheckInDay[] =>
  days.map((day, index) => ({ ...day, id: `day-${index + 1}` }));

describe("resolveToday", () => {
  // 20:00 → 02:00 in Nouakchott (UTC+0): two local dates, two event days.
  const lateNight = withIds(
    deriveEventDays(
      new Date("2026-11-20T20:00:00Z"),
      new Date("2026-11-21T02:00:00Z"),
      "Africa/Nouakchott",
    ),
  );

  test("just before and just after midnight pick the day whose hours contain now", () => {
    expect(resolveToday(lateNight, "Africa/Nouakchott", new Date("2026-11-20T23:59:00Z"))).toEqual({
      kind: "day",
      day: lateNight[0],
    });
    expect(resolveToday(lateNight, "Africa/Nouakchott", new Date("2026-11-21T00:01:00Z"))).toEqual({
      kind: "day",
      day: lateNight[1],
    });
  });

  test("midnight is computed in the event time zone, not in UTC", () => {
    // Riyadh is UTC+3: 21:30 UTC on the 19th is 00:30 on the 20th there.
    const days = withIds(
      deriveEventDays(
        new Date("2026-11-20T06:00:00Z"),
        new Date("2026-11-20T14:00:00Z"),
        "Asia/Riyadh",
      ),
    );
    expect(resolveToday(days, "Asia/Riyadh", new Date("2026-11-19T21:30:00Z"))).toEqual({
      kind: "day",
      day: days[0],
    });
    expect(resolveToday(days, "Asia/Riyadh", new Date("2026-11-19T20:30:00Z")).kind).toBe(
      "not_event_day",
    );
  });

  // Three days, 09:00 → 17:00 each.
  const threeDays = withIds(
    ["20", "21", "22"].map((date) => ({
      dayDate: `2026-11-${date}`,
      startsAt: new Date(`2026-11-${date}T09:00:00Z`),
      endsAt: new Date(`2026-11-${date}T17:00:00Z`),
    })),
  );

  test("a multi-day event: each local date is its own day, before doors open and after close", () => {
    const at = (iso: string) => resolveToday(threeDays, "Africa/Nouakchott", new Date(iso));
    expect(at("2026-11-21T12:00:00Z")).toEqual({ kind: "day", day: threeDays[1] });
    expect(at("2026-11-21T07:00:00Z")).toEqual({ kind: "day", day: threeDays[1] });
    expect(at("2026-11-21T23:30:00Z")).toEqual({ kind: "day", day: threeDays[1] });
    expect(at("2026-11-22T00:30:00Z")).toEqual({ kind: "day", day: threeDays[2] });
  });

  test("outside the event, not an event day with the nearest day suggested", () => {
    const at = (iso: string) => resolveToday(threeDays, "Africa/Nouakchott", new Date(iso));
    expect(at("2026-11-18T12:00:00Z")).toEqual({ kind: "not_event_day", nearest: threeDays[0] });
    expect(at("2026-11-25T12:00:00Z")).toEqual({ kind: "not_event_day", nearest: threeDays[2] });
    expect(resolveToday([], "Africa/Nouakchott", new Date())).toEqual({
      kind: "not_event_day",
      nearest: null,
    });
  });

  test("chooseCheckInDay: today is accepted, another day only with an explicit override", () => {
    const now = new Date("2026-11-21T12:00:00Z");
    const base = { days: threeDays, timeZone: "Africa/Nouakchott", now };
    expect(chooseCheckInDay({ ...base, requestedDayId: "day-2", override: false })).toEqual({
      kind: "day",
      day: threeDays[1],
      isToday: true,
    });
    expect(chooseCheckInDay({ ...base, requestedDayId: "day-1", override: false })).toEqual({
      kind: "not_event_day",
    });
    expect(chooseCheckInDay({ ...base, requestedDayId: "day-1", override: true })).toEqual({
      kind: "day",
      day: threeDays[0],
      isToday: false,
    });
    expect(chooseCheckInDay({ ...base, requestedDayId: "other", override: true })).toEqual({
      kind: "unknown_day",
    });
  });

  test("chooseCheckInDay outside the event needs the override", () => {
    const base = {
      days: threeDays,
      timeZone: "Africa/Nouakchott",
      now: new Date("2026-11-30T12:00:00Z"),
      requestedDayId: "day-3",
    };
    expect(chooseCheckInDay({ ...base, override: false }).kind).toBe("not_event_day");
    expect(chooseCheckInDay({ ...base, override: true }).kind).toBe("day");
  });
});
