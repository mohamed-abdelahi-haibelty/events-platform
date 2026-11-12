import { describe, expect, test } from "vitest";

import { getLocalized, MissingTranslationError } from "./localized";

describe("getLocalized with per-locale values", () => {
  const complete = { fr: "Forum de l'emploi", ar: "منتدى التوظيف", en: "Job fair" };

  test.each([
    ["fr", "Forum de l'emploi"],
    ["ar", "منتدى التوظيف"],
    ["en", "Job fair"],
  ] as const)("returns the %s value when it exists", (locale, expected) => {
    expect(getLocalized(complete, locale)).toBe(expected);
  });

  test("falls back to French first", () => {
    expect(getLocalized({ fr: "Salon", en: "Fair" }, "ar")).toBe("Salon");
    expect(getLocalized({ fr: "Salon", ar: "معرض" }, "en")).toBe("Salon");
  });

  test("then to English", () => {
    expect(getLocalized({ en: "Fair", ar: "معرض" }, "fr")).toBe("Fair");
    expect(getLocalized({ en: "Fair" }, "ar")).toBe("Fair");
  });

  test("then to Arabic", () => {
    expect(getLocalized({ ar: "معرض" }, "fr")).toBe("معرض");
    expect(getLocalized({ ar: "معرض" }, "en")).toBe("معرض");
  });

  test("treats empty, blank and null values as missing", () => {
    expect(getLocalized({ fr: "", en: "   ", ar: "معرض" }, "fr")).toBe("معرض");
    expect(getLocalized({ fr: null, en: "Fair", ar: null }, "ar")).toBe("Fair");
    expect(getLocalized({ ar: "\n\t", fr: "Salon" }, "ar")).toBe("Salon");
  });

  test("never returns an empty string", () => {
    expect(() => getLocalized({}, "fr")).toThrow(MissingTranslationError);
    expect(() => getLocalized({ fr: "", ar: " ", en: null }, "ar")).toThrow(
      MissingTranslationError,
    );
  });
});

describe("getLocalized with _fr/_ar/_en columns", () => {
  const city = { slug: "nouakchott", name_fr: "Nouakchott", name_ar: "نواكشوط", name_en: "" };

  test("reads the column for the requested locale", () => {
    expect(getLocalized(city, "ar", "name")).toBe("نواكشوط");
    expect(getLocalized(city, "fr", "name")).toBe("Nouakchott");
  });

  test("applies the same fallback order", () => {
    expect(getLocalized(city, "en", "name")).toBe("Nouakchott");
    expect(
      getLocalized({ name_fr: null, name_ar: "نواكشوط", name_en: "Nouakchott" }, "fr", "name"),
    ).toBe("Nouakchott");
  });

  test("names the field when every column is empty", () => {
    expect(() => getLocalized({ name_fr: "", name_ar: null, name_en: " " }, "fr", "name")).toThrow(
      /name/,
    );
  });
});
