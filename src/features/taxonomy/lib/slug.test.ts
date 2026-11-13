import { describe, expect, test } from "vitest";

import { generateSlug, SLUG_MAX_LENGTH, slugify } from "./slug";

describe("slugify", () => {
  test.each([
    ["Éducation & Formation", "education-formation"],
    ["Kaédi", "kaedi"],
    ["Aïoun", "aioun"],
    ["  Salon / Exposition  ", "salon-exposition"],
    ["Œuvres d'art", "oeuvres-d-art"],
    ["Forum 2026 — Édition spéciale!", "forum-2026-edition-speciale"],
    ["ÇA ÇHANGE", "ca-change"],
  ])("removes accents and punctuation: %s", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  test.each([
    ["نواكشوط", "nwakshwt"],
    ["منتدى التشغيل", "mntda-altshghyl"],
    ["مَعْرِض", "mard"],
    ["ندوة ٢٠٢٦", "ndwa-2026"],
    ["مؤتمر ۱۴۰۵", "mwtmr-1405"],
    ["Forum الشباب", "forum-alshbab"],
  ])("transliterates Arabic input: %s", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  test("returns an empty string when nothing can be kept", () => {
    expect(slugify("!!! — ???")).toBe("");
    expect(slugify("🎉")).toBe("");
  });

  test("cuts long names at the maximum length without a trailing hyphen", () => {
    const slug = slugify("conférence internationale ".repeat(10));
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH);
    expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

describe("generateSlug", () => {
  test("keeps the plain slug when it is free", () => {
    expect(generateSlug("Forum", new Set(["conference"]))).toBe("forum");
  });

  test("adds the first free numeric suffix to a duplicate", () => {
    expect(generateSlug("Forum", new Set(["forum"]))).toBe("forum-2");
    expect(generateSlug("Forum", new Set(["forum", "forum-2", "forum-3"]))).toBe("forum-4");
  });

  test("a suffixed slug still fits the maximum length", () => {
    const name = "a".repeat(SLUG_MAX_LENGTH + 10);
    const base = slugify(name);
    const slug = generateSlug(name, new Set([base]));
    expect(slug).toBe(`${"a".repeat(SLUG_MAX_LENGTH - 2)}-2`);
    expect(slug?.length).toBe(SLUG_MAX_LENGTH);
  });

  test("returns null when the name has no usable characters", () => {
    expect(generateSlug("???", new Set())).toBeNull();
  });
});
