import { describe, expect, test } from "vitest";

import { enterTarget, sameNameIds, walkInPrefill } from "./door";

describe("walkInPrefill", () => {
  test("a name: the first word is the first name, the rest the last name", () => {
    expect(walkInPrefill("Sidi Ould Cheikh")).toEqual({
      firstName: "Sidi",
      lastName: "Ould Cheikh",
      phone: "",
    });
    expect(walkInPrefill("  aïcha  ")).toEqual({ firstName: "aïcha", lastName: "", phone: "" });
  });

  test("a phone number, typed as people say it, goes to the phone field", () => {
    expect(walkInPrefill("36 00 11 22")).toEqual({
      firstName: "",
      lastName: "",
      phone: "36 00 11 22",
    });
    expect(walkInPrefill("+222 36001122").phone).toBe("+222 36001122");
  });
});

const person = (id: string, firstName: string, lastName: string) => ({ id, firstName, lastName });

describe("sameNameIds", () => {
  test("flags every result whose full name another result shares, case and accents aside", () => {
    const ids = sameNameIds([
      person("a", "Mohamed", "Ahmed"),
      person("b", "mohamed", "AHMED"),
      person("c", "Mohamed", "Ahmed Salem"),
      person("d", "Aïcha", "Ba"),
      person("e", "Aicha", "Ba"),
    ]);
    expect([...ids].sort()).toEqual(["a", "b", "d", "e"]);
  });

  test("no namesakes, nothing flagged", () => {
    expect(sameNameIds([person("a", "Omar", "Ba")]).size).toBe(0);
  });
});

describe("enterTarget", () => {
  const open = { id: "a", status: "confirmed" as const, checkIn: null };

  test("Enter validates only a single result that can still be validated", () => {
    expect(enterTarget([open], true)).toBe("a");
    expect(enterTarget([open, { ...open, id: "b" }], true)).toBeNull();
    expect(enterTarget([{ ...open, status: "cancelled" }], true)).toBeNull();
    expect(enterTarget([{ ...open, checkIn: { id: "c" } }], true)).toBeNull();
    expect(enterTarget([open], false)).toBeNull();
    expect(enterTarget([], true)).toBeNull();
  });
});
