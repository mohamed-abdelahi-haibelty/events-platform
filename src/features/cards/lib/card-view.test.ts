import { describe, expect, test } from "vitest";

import { cardState, registrationReference, showsQr } from "./card-view";

const ENDS_AT = new Date("2026-11-20T23:00:00Z");
const BEFORE = new Date("2026-11-20T20:00:00Z");
const AFTER = new Date("2026-11-21T00:00:00Z");

describe("cardState", () => {
  test("a confirmed registration of a QR event shows the QR", () => {
    const state = cardState({ status: "confirmed", qrEnabled: true, endsAt: ENDS_AT, now: BEFORE });
    expect(state).toBe("valid");
    expect(showsQr(state)).toBe(true);
  });

  test("without the QR option the card is for manual validation, no QR", () => {
    const state = cardState({
      status: "confirmed",
      qrEnabled: false,
      endsAt: ENDS_AT,
      now: BEFORE,
    });
    expect(state).toBe("manual");
    expect(showsQr(state)).toBe(false);
  });

  test("a cancelled registration never shows a QR, option or not, ended or not", () => {
    for (const qrEnabled of [true, false])
      for (const now of [BEFORE, AFTER]) {
        const state = cardState({ status: "cancelled", qrEnabled, endsAt: ENDS_AT, now });
        expect(state).toBe("cancelled");
        expect(showsQr(state)).toBe(false);
      }
  });

  test("once the event has ended the card stays, without a QR", () => {
    const state = cardState({ status: "confirmed", qrEnabled: true, endsAt: ENDS_AT, now: AFTER });
    expect(state).toBe("ended");
    expect(showsQr(state)).toBe(false);
    // The end instant itself still admits.
    expect(cardState({ status: "confirmed", qrEnabled: true, endsAt: ENDS_AT, now: ENDS_AT })).toBe(
      "valid",
    );
  });

  test("turning the option on later shows the QR on the next view, no migration", () => {
    const input = { status: "confirmed" as const, endsAt: ENDS_AT, now: BEFORE };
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
