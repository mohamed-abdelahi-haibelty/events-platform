import { describe, expect, it } from "vitest";

import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";

import { ERROR_CODES } from "./codes";
import { HTTP_STATUS } from "./http";

const CATALOGUES = { fr, ar, en };

describe("error catalogue", () => {
  it("covers every family of expected failure from the error-handling rules", () => {
    expect(ERROR_CODES).toEqual(
      expect.arrayContaining([
        "VALIDATION_FAILED",
        "UNAUTHENTICATED",
        "FORBIDDEN",
        "RATE_LIMITED",
        "NOT_FOUND",
        "EVENT_FULL",
        "QR_ALREADY_USED",
        "CONFLICT",
        "FILE_TOO_LARGE",
        "UNEXPECTED",
      ]),
    );
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });

  it.each(ERROR_CODES)("%s has an HTTP error status", (code) => {
    expect(HTTP_STATUS[code]).toBeGreaterThanOrEqual(400);
    expect(HTTP_STATUS[code]).toBeLessThan(600);
  });

  it.each(ERROR_CODES)("%s is translated in French, Arabic and English", (code) => {
    for (const [locale, catalogue] of Object.entries(CATALOGUES)) {
      const message: unknown = (catalogue.errors as Record<string, unknown>)[code];
      expect(
        typeof message === "string" && message.trim() !== "",
        `${locale}: errors.${code}`,
      ).toBe(true);
    }
  });

  it("has no translation for a code that does not exist", () => {
    for (const catalogue of Object.values(CATALOGUES)) {
      expect(Object.keys(catalogue.errors).sort()).toEqual([...ERROR_CODES].sort());
    }
  });
});
