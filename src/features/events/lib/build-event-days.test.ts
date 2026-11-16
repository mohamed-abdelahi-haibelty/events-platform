import { expect, test } from "vitest";
import { buildEventDays } from "./days";

const zone = "Africa/Nouakchott";
const at = (iso: string) => new Date(iso);
const iso = (days: { startsAt: Date; endsAt: Date }[]) =>
  days.map((day) => [day.startsAt.toISOString(), day.endsAt.toISOString()]);

test("a single-day event has exactly one entry with the event's hours", () => {
  const result = buildEventDays(at("2026-11-28T16:00Z"), at("2026-11-28T23:00Z"), zone, []);
  expect(result.ok && result.days).toEqual([
    {
      dayDate: "2026-11-28",
      startsAt: at("2026-11-28T16:00Z"),
      endsAt: at("2026-11-28T23:00Z"),
      label: null,
    },
  ]);
});

test("a multi-day event has one entry per day, with the daily hours by default", () => {
  const result = buildEventDays(at("2026-11-28T09:00Z"), at("2026-11-30T17:00Z"), zone, []);
  if (!result.ok) throw new Error("expected days");
  expect(result.days.map((day) => day.dayDate)).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"]);
  expect(iso(result.days)).toEqual([
    ["2026-11-28T09:00:00.000Z", "2026-11-28T17:00:00.000Z"],
    ["2026-11-29T09:00:00.000Z", "2026-11-29T17:00:00.000Z"],
    ["2026-11-30T09:00:00.000Z", "2026-11-30T17:00:00.000Z"],
  ]);
});

test("an overnight multi-day event keeps whole days clipped to its ends", () => {
  const result = buildEventDays(at("2026-11-28T20:00Z"), at("2026-11-29T02:00Z"), zone, []);
  if (!result.ok) throw new Error("expected days");
  expect(iso(result.days)).toEqual([
    ["2026-11-28T20:00:00.000Z", "2026-11-28T23:59:59.999Z"],
    ["2026-11-29T00:00:00.000Z", "2026-11-29T02:00:00.000Z"],
  ]);
});

test("edited labels and hours apply to their own day; other dates are ignored", () => {
  const result = buildEventDays(at("2026-11-28T09:00Z"), at("2026-11-29T17:00Z"), zone, [
    { date: "2026-11-29", label: "  Journée 2 ", start: "10:00", end: "12:30" },
    { date: "2026-12-25", label: "Hors période", start: "10:00", end: "11:00" },
  ]);
  if (!result.ok) throw new Error("expected days");
  expect(result.days[1]).toEqual({
    dayDate: "2026-11-29",
    startsAt: at("2026-11-29T10:00Z"),
    endsAt: at("2026-11-29T12:30Z"),
    label: "Journée 2",
  });
  expect(result.days[0]?.label).toBeNull();
});

test("hours outside the event or in the wrong order are refused, by day", () => {
  const result = buildEventDays(at("2026-11-28T09:00Z"), at("2026-11-29T17:00Z"), zone, [
    { date: "2026-11-28", start: "08:00", end: "12:00" },
    { date: "2026-11-29", start: "15:00", end: "11:00" },
  ]);
  expect(result).toEqual({ ok: false, invalid: [0, 1] });
});

test("an event longer than the day limit is refused", () => {
  expect(buildEventDays(at("2026-01-01T09:00Z"), at("2026-12-31T17:00Z"), zone, [], 100)).toEqual({
    ok: false,
    invalid: [],
  });
});
