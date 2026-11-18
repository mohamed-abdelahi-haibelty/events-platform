import { describe, expect, it } from "vitest";

import { dueDayPush, forYouWeekend } from "./schedule";

const event = (startsAt: string, timeZone = "Africa/Nouakchott") => ({
  status: "published" as const,
  startsAt: new Date(startsAt),
  timeZone,
});

describe("event-day and day-before pushes", () => {
  it("the morning of the event and the day before, in the event's time zone", () => {
    const now = new Date("2026-11-20T08:00:00Z");
    expect(dueDayPush(event("2026-11-20T21:00:00Z"), now)).toBe("event_day");
    expect(dueDayPush(event("2026-11-21T21:00:00Z"), now)).toBe("reminder_d1");
    expect(dueDayPush(event("2026-11-22T21:00:00Z"), now)).toBeNull();
    // 22:00 UTC on the 20th is already the 21st in Riyadh: the day before there.
    expect(dueDayPush(event("2026-11-20T22:00:00Z", "Asia/Riyadh"), now)).toBe("reminder_d1");
  });

  it("nothing once started, or for an event that is not published", () => {
    const now = new Date("2026-11-20T08:00:00Z");
    expect(dueDayPush(event("2026-11-20T07:00:00Z"), now)).toBeNull();
    expect(dueDayPush({ ...event("2026-11-20T21:00:00Z"), status: "cancelled" }, now)).toBeNull();
  });
});

describe("the weekly 'for you' push", () => {
  it("is due on Thursdays only, for the coming Friday to Sunday", () => {
    // Thursday 19 November 2026.
    expect(forYouWeekend(new Date("2026-11-19T08:00:00Z"), "Africa/Nouakchott")).toEqual({
      from: new Date("2026-11-20T00:00:00Z"),
      to: new Date("2026-11-23T00:00:00Z"),
      key: "2026-11-20",
    });
    expect(forYouWeekend(new Date("2026-11-18T08:00:00Z"), "Africa/Nouakchott")).toBeNull();
    expect(forYouWeekend(new Date("2026-11-20T08:00:00Z"), "Africa/Nouakchott")).toBeNull();
  });
});
