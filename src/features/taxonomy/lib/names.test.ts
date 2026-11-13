import { describe, expect, test } from "vitest";

import { localizedName } from "./names";

const entry = (fr: string, ar: string, en: string) => ({
  slug: "sante",
  names: { fr, ar, en },
});

describe("localizedName", () => {
  test("returns the name in the requested locale", () => {
    const health = entry("Santé", "الصحة", "Health");
    expect(localizedName(health, "fr")).toBe("Santé");
    expect(localizedName(health, "ar")).toBe("الصحة");
    expect(localizedName(health, "en")).toBe("Health");
  });

  test("falls back French, then English, then Arabic when a name is blank", () => {
    expect(localizedName(entry("Santé", "", "Health"), "ar")).toBe("Santé");
    expect(localizedName(entry(" ", "الصحة", "Health"), "fr")).toBe("Health");
    expect(localizedName(entry("", "الصحة", ""), "en")).toBe("الصحة");
  });

  test("never returns an empty string", () => {
    expect(localizedName(entry("", " ", ""), "fr")).toBe("sante");
  });
});
