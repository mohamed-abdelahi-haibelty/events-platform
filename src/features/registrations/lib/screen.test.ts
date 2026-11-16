import { describe, expect, test } from "vitest";

import type { EventQuestion } from "./questions";
import { REGISTRATION } from "@/lib/config";

import { registrationScreen, type ScreenProfile } from "./screen";

const NOW = new Date("2026-11-10T12:00Z");
const CONFIRMATION_MINUTES = REGISTRATION.confirmationMinutes;

const complete: ScreenProfile = {
  firstName: "Aïcha",
  lastName: "Mint Ahmed",
  birthDate: "2000-01-01",
  phone: "+22222123456",
  cityId: "019a0000-0000-7000-8000-000000000001",
  email: "aicha@example.test",
  profileCompletedAt: new Date("2026-10-01T00:00Z"),
};
const asks = (...fields: ("email" | "phone" | "city" | "birth_date")[]): EventQuestion[] =>
  fields.map((profileField, index) => ({ id: `p${index}`, kind: "profile", profileField }));

describe("registrationScreen", () => {
  test("an existing registration goes to the card, whatever else holds", () => {
    const registered = { at: new Date(NOW.getTime() - (CONFIRMATION_MINUTES + 1) * 60_000) };
    expect(
      registrationScreen({ registered, open: false, profile: null, questions: [], now: NOW }),
    ).toEqual({ kind: "registered" });
  });

  test("right after registering, the page keeps showing the confirmation", () => {
    const registered = { at: new Date(NOW.getTime() - 60_000) };
    // The last place was just taken by this person: the event is now full.
    expect(
      registrationScreen({ registered, open: false, profile: complete, questions: [], now: NOW }),
    ).toEqual({ kind: "confirmation" });
  });

  test("an event that does not take registrations now shows its state", () => {
    expect(
      registrationScreen({
        registered: null,
        open: false,
        profile: complete,
        questions: [],
        now: NOW,
      }),
    ).toEqual({ kind: "unavailable" });
  });

  test("a profile never completed asks only for its empty fields", () => {
    const profile = { ...complete, profileCompletedAt: null, phone: null, cityId: " " };
    expect(
      registrationScreen({ registered: null, open: true, profile, questions: [], now: NOW }),
    ).toEqual({
      kind: "profile",
      missing: ["phone", "cityId"],
    });
  });

  test("a new account without any detail asks for the whole profile", () => {
    const profile = {
      ...complete,
      firstName: null,
      lastName: null,
      birthDate: null,
      phone: null,
      cityId: null,
      profileCompletedAt: null,
    };
    expect(
      registrationScreen({ registered: null, open: true, profile, questions: [], now: NOW }),
    ).toEqual({
      kind: "profile",
      missing: ["firstName", "lastName", "birthDate", "phone", "cityId"],
    });
  });

  test("a completed profile missing a field the event asks for completes just that field", () => {
    const profile = { ...complete, birthDate: null };
    expect(
      registrationScreen({
        registered: null,
        open: true,
        profile,
        questions: asks("phone", "birth_date"),
        now: NOW,
      }),
    ).toEqual({ kind: "profile", missing: ["birthDate"] });
    // Not asked by this event: nothing to complete.
    expect(
      registrationScreen({
        registered: null,
        open: true,
        profile,
        questions: asks("phone"),
        now: NOW,
      }),
    ).toEqual({ kind: "form" });
  });

  test("a complete profile goes straight to the form", () => {
    expect(
      registrationScreen({
        registered: null,
        open: true,
        profile: complete,
        questions: asks("email", "phone", "city", "birth_date"),
        now: NOW,
      }),
    ).toEqual({ kind: "form" });
  });
});
