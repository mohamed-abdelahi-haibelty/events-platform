import { expect, test } from "vitest";

import { AUDIENCE_SUGGESTIONS, hasAudience, toggleAudience } from "./audience";

test("a chip adds its audience to the text, separated by commas", () => {
  expect(toggleAudience("", "Étudiants", "fr")).toBe("Étudiants");
  expect(toggleAudience("Étudiants", "Entrepreneurs", "fr")).toBe("Étudiants, Entrepreneurs");
  expect(toggleAudience("الطلاب", "رواد الأعمال", "ar")).toBe("الطلاب، رواد الأعمال");
});

test("a chip already in the text removes it, whatever its case and spacing", () => {
  expect(toggleAudience("Étudiants, Entrepreneurs", "Étudiants", "fr")).toBe("Entrepreneurs");
  expect(toggleAudience("étudiants ,  Familles", "Étudiants", "fr")).toBe("Familles");
  expect(hasAudience("Jeunes diplômés, familles", "Familles")).toBe(true);
  expect(hasAudience("Jeunes diplômés", "Familles")).toBe(false);
});

test("free text the organizer typed is kept", () => {
  expect(toggleAudience("Chercheurs en biologie", "Étudiants", "fr")).toBe(
    "Chercheurs en biologie, Étudiants",
  );
});

test("each language has the same suggestions", () => {
  expect(AUDIENCE_SUGGESTIONS.fr).toHaveLength(AUDIENCE_SUGGESTIONS.ar.length);
  expect(AUDIENCE_SUGGESTIONS.fr).toHaveLength(AUDIENCE_SUGGESTIONS.en.length);
});
