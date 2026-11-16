import { describe, expect, test } from "vitest";

import type { EventQuestion } from "./questions";
import { registrationScreen, type ScreenProfile } from "./screen";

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
    expect(
      registrationScreen({ registered: true, open: false, profile: null, questions: [] }),
    ).toEqual({ kind: "registered" });
  });

  test("an event that does not take registrations now shows its state", () => {
    expect(
      registrationScreen({ registered: false, open: false, profile: complete, questions: [] }),
    ).toEqual({ kind: "unavailable" });
  });

  test("a profile never completed asks only for its empty fields", () => {
    const profile = { ...complete, profileCompletedAt: null, phone: null, cityId: " " };
    expect(registrationScreen({ registered: false, open: true, profile, questions: [] })).toEqual({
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
    expect(registrationScreen({ registered: false, open: true, profile, questions: [] })).toEqual({
      kind: "profile",
      missing: ["firstName", "lastName", "birthDate", "phone", "cityId"],
    });
  });

  test("a completed profile missing a field the event asks for completes just that field", () => {
    const profile = { ...complete, birthDate: null };
    expect(
      registrationScreen({
        registered: false,
        open: true,
        profile,
        questions: asks("phone", "birth_date"),
      }),
    ).toEqual({ kind: "profile", missing: ["birthDate"] });
    // Not asked by this event: nothing to complete.
    expect(
      registrationScreen({ registered: false, open: true, profile, questions: asks("phone") }),
    ).toEqual({ kind: "form" });
  });

  test("a complete profile goes straight to the form", () => {
    expect(
      registrationScreen({
        registered: false,
        open: true,
        profile: complete,
        questions: asks("email", "phone", "city", "birth_date"),
      }),
    ).toEqual({ kind: "form" });
  });
});
