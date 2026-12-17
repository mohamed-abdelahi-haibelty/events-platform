import { describe, expect, it } from "vitest";

import type { ManifestRegistration } from "@/lib/pwa/scanner-types";
import type { VerifyResult } from "@/lib/qr/token";

import { decideLocalScan } from "./local-decision";

const payload = { eventId: "event", registrationId: "registration", nonce: "nonce" };
const verified = { ok: true, kid: "one", payload } satisfies VerifyResult;
const registration: ManifestRegistration = {
  id: payload.registrationId,
  nonce: payload.nonce,
  status: "confirmed",
  name: "Aïcha Ba",
  used: [],
};

const facts = { eventId: "event", dayId: "today", dayIsValid: true, registration };

describe("local scan decision", () => {
  it("accepts a verified card with a matching registration and nonce", () => {
    expect(decideLocalScan(facts, { verified })).toEqual({
      outcome: "valid",
      name: "Aïcha Ba",
      provisional: false,
    });
  });

  it("refuses invalid signatures, wrong events and stale nonces", () => {
    expect(decideLocalScan(facts, { verified: { ok: false, reason: "bad_signature" } })).toEqual({
      outcome: "invalid",
      code: "QR_INVALID",
    });
    expect(decideLocalScan({ ...facts, eventId: "different" }, { verified })).toEqual({
      outcome: "invalid",
      code: "QR_WRONG_EVENT",
    });
    expect(
      decideLocalScan(
        { ...facts, registration: { ...registration, nonce: "different" } },
        { verified },
      ),
    ).toEqual({ outcome: "invalid", code: "QR_INVALID" });
  });

  it("marks unknown verified registrations as provisional only on the current day", () => {
    const late = { ...facts, registration: undefined };
    expect(decideLocalScan(late, { verified })).toEqual({
      outcome: "valid",
      name: null,
      provisional: true,
    });
    expect(decideLocalScan(late, { verified: null })).toEqual({
      outcome: "invalid",
      code: "QR_INVALID",
    });
    expect(decideLocalScan({ ...late, dayIsValid: false }, { verified })).toEqual({
      outcome: "invalid",
      code: "NOT_EVENT_DAY",
    });
  });

  it("rejects a cancelled registration before exposing whether it was used", () => {
    const used = { dayId: "today", at: "2026-11-21T10:00:00Z", method: "manual" } as const;
    expect(
      decideLocalScan(
        { ...facts, registration: { ...registration, status: "cancelled", used: [used] } },
        { verified },
      ),
    ).toEqual({ outcome: "invalid", code: "REGISTRATION_CANCELLED" });
    expect(
      decideLocalScan(
        { ...facts, registration: { ...registration, used: [used] }, dayIsValid: false },
        { verified },
      ),
    ).toEqual({ outcome: "invalid", code: "NOT_EVENT_DAY" });
  });

  it("refuses a local repeat for the same day and counts each event day separately", () => {
    const local = { dayId: "today", at: "2026-11-21T10:00:00Z", method: "qr" } as const;
    expect(decideLocalScan({ ...facts, local }, { verified: null })).toEqual({
      outcome: "already_used",
      at: local.at,
      method: "qr",
      name: "Aïcha Ba",
    });
    expect(
      decideLocalScan(
        { ...facts, dayId: "tomorrow", registration: { ...registration, used: [local] } },
        { verified },
      ),
    ).toEqual({ outcome: "valid", name: "Aïcha Ba", provisional: false });
  });

  it("names the person on a repeat so the door can compare, and stays nameless when unknown", () => {
    const local = { dayId: "today", at: "2026-11-21T10:00:00Z", method: "manual" } as const;
    expect(
      decideLocalScan({ ...facts, registration: { ...registration, used: [local] } }, { verified }),
    ).toEqual({ outcome: "already_used", at: local.at, method: "manual", name: "Aïcha Ba" });
    expect(decideLocalScan({ ...facts, registration: undefined, local }, { verified })).toEqual({
      outcome: "already_used",
      at: local.at,
      method: "manual",
      name: null,
    });
  });
});
