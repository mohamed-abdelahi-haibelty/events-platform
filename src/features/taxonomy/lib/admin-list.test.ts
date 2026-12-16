import { expect, test } from "vitest";

import { needsTranslation, selectTaxonomy } from "./admin-list";

const entry = (slug: string, nameFr: string, nameAr: string, eventCount: number) => ({
  slug,
  nameFr,
  nameAr,
  nameEn: slug,
  eventCount,
});
const items = [
  entry("education", "Éducation", "التعليم", 2),
  entry("sport", "Sport", "الرياضة", 9),
  entry("music", "Musique", "الموسيقى", 2),
];
const slugs = (input: Parameters<typeof selectTaxonomy>[1]) =>
  selectTaxonomy(items, input).map(({ slug }) => slug);

test("keeps the display order by default", () => {
  expect(slugs({})).toEqual(["education", "sport", "music"]);
});

test("finds a name in any language or a slug, whatever the accents and case", () => {
  expect(slugs({ q: "educa" })).toEqual(["education"]);
  expect(slugs({ q: "MUSIQUE" })).toEqual(["music"]);
  expect(slugs({ q: "الرياضة" })).toEqual(["sport"]);
  expect(slugs({ q: "nothing" })).toEqual([]);
});

test("sorts by use, keeping the display order between equals", () => {
  expect(slugs({ sort: "usage" })).toEqual(["sport", "education", "music"]);
});

test("finds names left in another language", () => {
  const names = { nameFr: "Musique", nameAr: "الموسيقى", nameEn: "Music" };
  expect(needsTranslation(names)).toBe(false);
  expect(needsTranslation({ ...names, nameAr: "Musique" })).toBe(true);
  expect(needsTranslation({ ...names, nameEn: "الموسيقى" })).toBe(true);
  // The same word in French and English is not a missing translation.
  expect(needsTranslation({ nameFr: "Sport", nameAr: "الرياضة", nameEn: "Sport" })).toBe(false);
  const todo = entry("todo", "Danse", "Danse", 0);
  expect(selectTaxonomy([...items, todo], { untranslated: true })).toEqual([todo]);
});
