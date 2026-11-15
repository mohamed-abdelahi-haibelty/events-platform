import { expect, test } from "vitest";
import { generateOrganizerSlug } from "./slug";

const PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

test("latin names become lower-case words without accents", () => {
  expect(generateOrganizerSlug("Comédie Pod  & Co.")).toBe("comedie-pod-co");
  expect(generateOrganizerSlug("  École Supérieure 2026 ")).toBe("ecole-superieure-2026");
});

test("names without latin letters or digits fall back to a neutral stem", () => {
  expect(generateOrganizerSlug("جمعية الثقافة")).toBe("organisateur");
  expect(generateOrganizerSlug("جمعية 2026")).toBe("2026");
});

test("a suffix disambiguates a taken slug and must be short lowercase alphanumerics", () => {
  expect(generateOrganizerSlug("Comedy Pod", "a1b2c3")).toBe("comedy-pod-a1b2c3");
  expect(() => generateOrganizerSlug("Comedy Pod", "UPPER")).toThrow(RangeError);
});

test("long names are cut on a word boundary and always match the database rule", () => {
  const slug = generateOrganizerSlug(`${"Association ".repeat(20)}finale`, "zz9zz9");
  expect(slug.length).toBeLessThanOrEqual(67);
  for (const value of [slug, generateOrganizerSlug("---"), generateOrganizerSlug("a--b")])
    expect(value).toMatch(PATTERN);
});
