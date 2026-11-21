import { describe, expect, test } from "vitest";

import { resolveToday } from "@/features/checkin/lib/current-day";

import { cardState, lastDayEnd, registrationReference, showsQr } from "./card-view";

// Nouakchott is UTC+0 all year; Riyadh is UTC+3; Paris is UTC+1 in November.
const ENDS_AT = new Date("2026-11-20T23:00:00Z");
const BEFORE = new Date("2026-11-20T20:00:00Z");
const base = {
  status: "confirmed" as const,
  eventStatus: "published" as const,
  qrEnabled: true,
  timeZone: "Africa/Nouakchott",
};

describe("lastDayEnd", () => {
  test("the end of the event's last day, at midnight in the event time zone", () => {
    expect(lastDayEnd(ENDS_AT, "Africa/Nouakchott")).toEqual(new Date("2026-11-21T00:00:00Z"));
    // 23:00 UTC is already 02:00 on the 21st in Riyadh: the last day is the 21st there.
    expect(lastDayEnd(ENDS_AT, "Asia/Riyadh")).toEqual(new Date("2026-11-21T21:00:00Z"));
    // 22:00 UTC is 23:00 in Paris: the day ends one hour later, at local midnight.
    expect(lastDayEnd(new Date("2026-11-20T22:00:00Z"), "Europe/Paris")).toEqual(
      new Date("2026-11-20T23:00:00Z"),
    );
  });

  test("an event ending exactly at local midnight ends with that midnight", () => {
    const midnight = new Date("2026-11-21T00:00:00Z");
    expect(lastDayEnd(midnight, "Africa/Nouakchott")).toEqual(midnight);
  });
});

describe("cardState", () => {
  test("an entry applies to its event day and the card resets at local midnight", () => {
    const checkedInAt = new Date("2026-11-20T18:47:00Z");
    const days = [
      {
        id: "first",
        dayDate: "2026-11-20",
        startsAt: new Date("2026-11-20T16:00:00Z"),
        endsAt: new Date("2026-11-20T20:00:00Z"),
      },
      {
        id: "second",
        dayDate: "2026-11-21",
        startsAt: new Date("2026-11-21T16:00:00Z"),
        endsAt: new Date("2026-11-21T20:00:00Z"),
      },
    ];
    const timeZone = "Asia/Riyadh";
    const states = ["2026-11-20T20:59:59Z", "2026-11-20T21:00:00Z"].map((instant) => {
      const now = new Date(instant);
      const today = resolveToday(days, timeZone, now);
      return cardState({
        ...base,
        now,
        timeZone,
        endsAt: new Date("2026-11-21T20:00:00Z"),
        checkedInAt: today.kind === "day" && today.day.id === "first" ? checkedInAt : null,
      });
    });
    expect(states).toEqual(["checked_in", "valid"]);
  });

  test("cancellation and past outrank attendance, which outranks either active state", () => {
    const input = { ...base, endsAt: ENDS_AT, now: BEFORE, checkedInAt: BEFORE };
    expect(cardState({ ...input, status: "cancelled" })).toBe("cancelled");
    expect(cardState({ ...input, eventStatus: "cancelled" })).toBe("event_cancelled");
    expect(cardState({ ...input, now: new Date("2026-11-21T00:00:00Z") })).toBe("past");
    expect(cardState({ ...input, qrEnabled: false })).toBe("checked_in");
    expect(showsQr("checked_in", false)).toBe(false);
    expect(showsQr("checked_in", true)).toBe(true);
  });

  test("a cancelled event shows no QR, before or after its end; a cancellation outranks it", () => {
    for (const now of [BEFORE, new Date("2026-11-22T00:00:00Z")]) {
      const state = cardState({ ...base, eventStatus: "cancelled", endsAt: ENDS_AT, now });
      expect(state).toBe("event_cancelled");
      expect(showsQr(state)).toBe(false);
    }
    expect(
      cardState({
        ...base,
        status: "cancelled",
        eventStatus: "cancelled",
        endsAt: ENDS_AT,
        now: BEFORE,
      }),
    ).toBe("cancelled");
  });

  test("a confirmed registration of a QR event shows the QR", () => {
    const state = cardState({ ...base, endsAt: ENDS_AT, now: BEFORE });
    expect(state).toBe("valid");
    expect(showsQr(state)).toBe(true);
  });

  test("without the QR option the card is for manual validation, no QR", () => {
    const state = cardState({ ...base, qrEnabled: false, endsAt: ENDS_AT, now: BEFORE });
    expect(state).toBe("no_qr");
    expect(showsQr(state)).toBe(false);
  });

  test("the card stays valid for the rest of the last day, then thanks the participant", () => {
    const afterEnd = new Date("2026-11-20T23:30:00Z");
    expect(cardState({ ...base, endsAt: ENDS_AT, now: afterEnd })).toBe("valid");
    const nextDay = new Date("2026-11-21T00:00:00Z");
    const state = cardState({ ...base, endsAt: ENDS_AT, now: nextDay });
    expect(state).toBe("past");
    expect(showsQr(state)).toBe(false);
  });

  test("past follows the event time zone, not UTC", () => {
    const now = new Date("2026-11-21T10:00:00Z");
    expect(cardState({ ...base, endsAt: ENDS_AT, now })).toBe("past");
    // Still the 21st in Riyadh, where the event's last day is the 21st.
    expect(cardState({ ...base, timeZone: "Asia/Riyadh", endsAt: ENDS_AT, now })).toBe("valid");
    expect(
      cardState({
        ...base,
        timeZone: "Asia/Riyadh",
        endsAt: ENDS_AT,
        now: new Date("2026-11-21T21:00:00Z"),
      }),
    ).toBe("past");
  });

  test("a past event without the QR option is past too", () => {
    const now = new Date("2026-11-22T00:00:00Z");
    expect(cardState({ ...base, qrEnabled: false, endsAt: ENDS_AT, now })).toBe("past");
  });

  test("cancelled beats past: a cancelled card never shows a QR, before or after", () => {
    for (const qrEnabled of [true, false])
      for (const now of [BEFORE, new Date("2026-12-01T00:00:00Z")]) {
        const state = cardState({ ...base, status: "cancelled", qrEnabled, endsAt: ENDS_AT, now });
        expect(state).toBe("cancelled");
        expect(showsQr(state)).toBe(false);
      }
  });

  test("turning the option on later shows the QR on the next view, no migration", () => {
    const input = { ...base, endsAt: ENDS_AT, now: BEFORE };
    expect(showsQr(cardState({ ...input, qrEnabled: false }))).toBe(false);
    expect(showsQr(cardState({ ...input, qrEnabled: true }))).toBe(true);
  });
});

describe("registrationReference", () => {
  test("the random tail of the id, grouped for reading aloud", () => {
    expect(registrationReference("0195f3a2-7c1e-7d40-9a8b-1c2d3e4f5a6b")).toBe("3E4F-5A6B");
  });

  test("differs between registrations of the same moment", () => {
    expect(registrationReference("0195f3a2-7c1e-7d40-9a8b-000000000001")).not.toBe(
      registrationReference("0195f3a2-7c1e-7d40-9a8b-000000000002"),
    );
  });
});
