import { describe, expect, test } from "vitest";

import { decideEligibility, type EligibilityInput } from "./eligibility";
import type { EventQuestion } from "./questions";

const now = new Date("2026-11-10T12:00Z");
const event: EligibilityInput["event"] = {
  status: "published",
  ctaMode: "register",
  startsAt: new Date("2026-11-20T10:00Z"),
  endsAt: new Date("2026-11-20T18:00Z"),
  registrationOpensAt: new Date("2026-11-01T00:00Z"),
  registrationClosesAt: new Date("2026-11-19T00:00Z"),
  capacity: 10,
  registeredCount: 3,
};
const profile: EligibilityInput["profile"] = {
  completedAt: new Date("2026-10-01T00:00Z"),
  email: "aicha@example.test",
  phone: null,
  cityId: "0190b000-0000-7000-8000-00000000c171",
  birthDate: null,
};
const asksPhone: EventQuestion[] = [{ id: "q-phone", kind: "profile", profileField: "phone" }];
const asksCity: EventQuestion[] = [{ id: "q-city", kind: "profile", profileField: "city" }];

const decide = (overrides: Partial<EligibilityInput> = {}) =>
  decideEligibility({ event, now, profile, questions: [], ...overrides });

describe("decideEligibility", () => {
  test("an open event and a complete profile may register", () => {
    expect(decide()).toEqual({ ok: true });
    expect(decide({ questions: asksCity })).toEqual({ ok: true });
  });

  test.each([
    ["cancelled event", { status: "cancelled" as const }, "EVENT_CANCELLED"],
    [
      "before opening",
      { registrationOpensAt: new Date("2026-11-11T00:00Z") },
      "REGISTRATION_NOT_OPEN",
    ],
    [
      "after closing",
      { registrationClosesAt: new Date("2026-11-09T00:00Z") },
      "REGISTRATION_CLOSED",
    ],
    ["full", { registeredCount: 10 }, "EVENT_FULL"],
    ["external link", { ctaMode: "external_link" as const }, "NOT_FOUND"],
    ["contact button", { ctaMode: "contact" as const }, "NOT_FOUND"],
    ["no button", { ctaMode: "none" as const }, "NOT_FOUND"],
    ["draft", { status: "draft" as const }, "NOT_FOUND"],
    ["archived", { status: "archived" as const }, "NOT_FOUND"],
  ])("%s is refused", (_, change, code) => {
    expect(decide({ event: { ...event, ...change } })).toEqual({ ok: false, code });
  });

  test("no capacity accepts any count", () => {
    expect(decide({ event: { ...event, capacity: null, registeredCount: 5000 } })).toEqual({
      ok: true,
    });
  });

  test("the event's state is decided before the profile", () => {
    expect(
      decide({
        event: { ...event, registeredCount: 10 },
        profile: { ...profile, completedAt: null },
      }),
    ).toEqual({ ok: false, code: "EVENT_FULL" });
  });

  test("an incomplete profile is refused", () => {
    expect(decide({ profile: { ...profile, completedAt: null } })).toEqual({
      ok: false,
      code: "PROFILE_INCOMPLETE",
      missingFields: [],
    });
  });

  test("a profile field the event asks for and the profile lacks is refused, named", () => {
    expect(decide({ questions: asksPhone })).toEqual({
      ok: false,
      code: "PROFILE_INCOMPLETE",
      missingFields: ["phone"],
    });
  });
});
