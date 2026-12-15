import { describe, expect, test } from "vitest";

import { whenLabels } from "./when-labels";

const ongoing = {
  untilDay: (day: string) => `until ${day}`,
  untilTime: (time: string) => `until ${time}`,
};
const event = (startsAt: string, endsAt: string) => ({
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
  timezone: "Africa/Nouakchott",
});
const CONCERT = event("2026-12-25T17:00Z", "2026-12-25T22:00Z");
const WEEK = event("2026-12-14T09:00Z", "2026-12-20T18:00Z");

describe("whenLabels", () => {
  test("a single day gives its weekday and start time", () => {
    expect(whenLabels(CONCERT, { locale: "fr", ongoing })).toEqual({
      day: "25",
      month: "déc.",
      beside: "vendredi · 17:00",
      alone: "ven. 25 déc. · 17:00",
      full: "vendredi 25 décembre 2026, 17:00",
      severalDays: false,
      ongoing: false,
    });
  });

  test("several days of one month show the range, also on the date tile", () => {
    const labels = whenLabels(WEEK, { locale: "fr", ongoing });
    expect(labels.day).toBe("14–20");
    expect(labels.alone.replace(/\s/g, " ")).toBe("14–20 déc. · 09:00");
    expect(labels.severalDays).toBe(true);
  });

  test("an event over two months keeps its first day on the date tile", () => {
    const labels = whenLabels(event("2026-12-28T09:00Z", "2027-01-03T18:00Z"), {
      locale: "fr",
      ongoing,
    });
    expect(labels.day).toBe("28");
    expect(labels.alone).toMatch(/28 déc\..*3 janv\./);
  });

  test("an event under way says until when", () => {
    const during = { locale: "fr" as const, ongoing, now: new Date("2026-12-15T12:00Z") };
    expect(whenLabels(WEEK, during)).toMatchObject({ alone: "until 20 déc.", ongoing: true });
    expect(whenLabels(CONCERT, { ...during, now: new Date("2026-12-25T18:00Z") })).toMatchObject({
      beside: "until 22:00",
      ongoing: true,
    });
  });

  test("an event ending at midnight ends on the evening before", () => {
    const labels = whenLabels(event("2026-12-14T09:00Z", "2026-12-17T00:00Z"), {
      locale: "fr",
      ongoing,
    });
    expect(labels.day).toBe("14–16");
  });

  test("Arabic keeps Western digits", () => {
    expect(whenLabels(WEEK, { locale: "ar", ongoing }).alone).toMatch(/14.*20/);
  });
});
