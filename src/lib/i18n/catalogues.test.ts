import { describe, expect, test } from "vitest";

import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { APP_NAME, LOCALES } from "../config";
import { getDirection } from "./direction";

describe("product name", () => {
  test("French and English show the configured name", () => {
    expect(fr.common.appName).toBe(APP_NAME);
    expect(en.common.appName).toBe(APP_NAME);
  });

  test("Arabic shows the owner-approved Arabic name", () => {
    expect(ar.common.appName).toBe("فعاليات HEC");
  });
});

describe("direction", () => {
  test("only Arabic is written from right to left", () => {
    expect(LOCALES.map((locale) => [locale, getDirection(locale)])).toEqual([
      ["fr", "ltr"],
      ["ar", "rtl"],
      ["en", "ltr"],
    ]);
  });
});
