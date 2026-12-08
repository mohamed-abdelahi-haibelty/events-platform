import { expect, test } from "vitest";

import { guessContentLocale } from "./content-locale";

test("a title in Arabic script is written in Arabic", () => {
  expect(guessContentLocale("ملتقى التوظيف 2027", "fr")).toBe("ar");
  expect(guessContentLocale("Forum ملتقى", "en")).toBe("ar");
});

test("a Latin title follows the interface language, French on the Arabic interface", () => {
  expect(guessContentLocale("Forum de l'emploi", "fr")).toBe("fr");
  expect(guessContentLocale("Job fair", "en")).toBe("en");
  expect(guessContentLocale("Forum de l'emploi", "ar")).toBe("fr");
  expect(guessContentLocale("", "ar")).toBe("ar");
});
