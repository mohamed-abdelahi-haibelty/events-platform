import { describe, expect, it } from "vitest";

import { dueReminders } from "./reminders";

const NOUAKCHOTT = "Africa/Nouakchott"; // UTC+0, no daylight saving
const PARIS = "Europe/Paris"; // UTC+1 in winter

const event = (startsAt: string, timeZone = NOUAKCHOTT, status = "published" as const) => ({
  status,
  startsAt: new Date(startsAt),
  timeZone,
});

describe("dueReminders", () => {
  it("is D-3 exactly three calendar days before the start date", () => {
    expect(dueReminders(event("2026-12-10T20:00:00Z"), new Date("2026-12-07T07:00:00Z"))).toEqual([
      "d3",
    ]);
  });

  it("is D-1 the calendar day before the start date", () => {
    expect(dueReminders(event("2026-12-10T20:00:00Z"), new Date("2026-12-09T07:00:00Z"))).toEqual([
      "d1",
    ]);
  });

  it("is nothing four days before or in between beyond the catch-up day", () => {
    expect(dueReminders(event("2026-12-10T20:00:00Z"), new Date("2026-12-06T07:00:00Z"))).toEqual(
      [],
    );
    expect(dueReminders(event("2026-12-20T20:00:00Z"), new Date("2026-12-07T07:00:00Z"))).toEqual(
      [],
    );
  });

  it("counts calendar days, not 24-hour periods: an early start the day after is D-1", () => {
    // 07:00 on the 9th to 01:00 on the 10th is only 18 hours, but it is the day before.
    expect(dueReminders(event("2026-12-10T01:00:00Z"), new Date("2026-12-09T07:00:00Z"))).toEqual([
      "d1",
    ]);
  });

  it("uses the event's time zone around midnight", () => {
    // 23:30 UTC on the 6th is already 00:30 on the 7th in Paris: D-3 for a Paris event…
    const now = new Date("2026-12-06T23:30:00Z");
    expect(dueReminders(event("2026-12-10T09:00:00Z", PARIS), now)).toEqual(["d3"]);
    // …but still the 6th (D-4) for the same instant in Nouakchott.
    expect(dueReminders(event("2026-12-10T09:00:00Z", NOUAKCHOTT), now)).toEqual([]);
  });

  it("catches up D-3 the next day after a missed run", () => {
    expect(dueReminders(event("2026-12-10T20:00:00Z"), new Date("2026-12-08T07:00:00Z"))).toEqual([
      "d3",
    ]);
  });

  it("catches up D-1 on the event day while it has not started", () => {
    expect(dueReminders(event("2026-12-10T20:00:00Z"), new Date("2026-12-10T07:00:00Z"))).toEqual([
      "d1",
    ]);
  });

  it("never sends D-3 once the D-1 window has opened", () => {
    for (const now of ["2026-12-09T07:00:00Z", "2026-12-10T07:00:00Z"]) {
      expect(dueReminders(event("2026-12-10T20:00:00Z"), new Date(now))).not.toContain("d3");
    }
  });

  it("sends nothing once the event has started", () => {
    expect(dueReminders(event("2026-12-10T06:00:00Z"), new Date("2026-12-10T07:00:00Z"))).toEqual(
      [],
    );
    expect(dueReminders(event("2026-12-10T07:00:00Z"), new Date("2026-12-10T07:00:00Z"))).toEqual(
      [],
    );
  });

  it("bases a multi-day event on its first day", () => {
    // Runs 10–12 December: the 11th is inside the event, not "D-1" of the last day.
    const multiDay = event("2026-12-10T09:00:00Z");
    expect(dueReminders(multiDay, new Date("2026-12-07T07:00:00Z"))).toEqual(["d3"]);
    expect(dueReminders(multiDay, new Date("2026-12-11T07:00:00Z"))).toEqual([]);
  });

  it("sends nothing for a cancelled or unpublished event", () => {
    const now = new Date("2026-12-09T07:00:00Z");
    for (const status of ["cancelled", "draft", "archived"] as const) {
      expect(dueReminders({ ...event("2026-12-10T20:00:00Z"), status }, now)).toEqual([]);
    }
  });
});
