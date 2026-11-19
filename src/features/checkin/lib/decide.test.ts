import { describe, expect, test } from "vitest";

import { decideCheckIn, DECISION_CODES } from "./decide";

const eventId = "event-1";
const confirmed = { eventId, status: "confirmed" as const };
const existing = { id: "check-1", at: new Date("2026-11-20T18:52:00Z"), method: "manual" as const };
const base = { registration: confirmed, eventId, dayIsValid: true, existing: null };

describe("decideCheckIn", () => {
  test("valid: confirmed, this event, a valid day, not yet checked in", () => {
    expect(decideCheckIn(base)).toEqual({ outcome: "valid" });
  });

  test("already_used carries when and how the first check-in happened", () => {
    expect(decideCheckIn({ ...base, existing })).toEqual({
      outcome: "already_used",
      original: existing,
    });
  });

  test("cancelled registration", () => {
    expect(
      decideCheckIn({ ...base, registration: { eventId, status: "cancelled" }, existing }),
    ).toEqual({ outcome: "cancelled" });
  });

  test("wrong_event: another event's registration, or no registration at all", () => {
    expect(decideCheckIn({ ...base, registration: { ...confirmed, eventId: "event-2" } })).toEqual({
      outcome: "wrong_event",
    });
    expect(decideCheckIn({ ...base, registration: null })).toEqual({ outcome: "wrong_event" });
  });

  test("not_event_day", () => {
    expect(decideCheckIn({ ...base, dayIsValid: false, existing })).toEqual({
      outcome: "not_event_day",
    });
  });

  test("refusals come in a fixed order: event, then cancellation, then day", () => {
    expect(
      decideCheckIn({
        registration: { eventId: "event-2", status: "cancelled" },
        eventId,
        dayIsValid: false,
        existing,
      }).outcome,
    ).toBe("wrong_event");
    expect(
      decideCheckIn({
        registration: { eventId, status: "cancelled" },
        eventId,
        dayIsValid: false,
        existing: null,
      }).outcome,
    ).toBe("cancelled");
  });

  test("each refusal has its error code", () => {
    expect(DECISION_CODES).toEqual({
      already_used: "QR_ALREADY_USED",
      cancelled: "REGISTRATION_CANCELLED",
      wrong_event: "QR_WRONG_EVENT",
      not_event_day: "NOT_EVENT_DAY",
    });
  });
});
