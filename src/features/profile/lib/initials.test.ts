import { describe, expect, it } from "vitest";

import { initialsOf } from "./initials";

describe("initialsOf", () => {
  it("takes the first letter of the first and last name", () => {
    expect(initialsOf({ firstName: "Sara", lastName: "Al Harbi", name: "" })).toBe("SA");
  });

  it("keeps non-Latin letters whole", () => {
    expect(initialsOf({ firstName: "سارة", lastName: "الحربي", name: "" })).toBe("سا");
    expect(initialsOf({ firstName: "Émile", lastName: "Ölund", name: "" })).toBe("ÉÖ");
  });

  it("falls back to the display name when the profile has no names yet", () => {
    expect(initialsOf({ firstName: null, lastName: null, name: "mariem ahmed" })).toBe("MA");
    expect(initialsOf({ firstName: "Mariem", lastName: " ", name: "" })).toBe("M");
  });

  it("is empty when nothing is known", () => {
    expect(initialsOf({ firstName: null, lastName: null, name: " " })).toBe("");
  });
});
