import { describe, expect, test } from "vitest";

import { foldSearchText, parseSearchText, searchPatterns } from "./search-text";

describe("parseSearchText", () => {
  test("trims, collapses spaces and bounds the length", () => {
    expect(parseSearchText("  Rock   Night ")).toBe("Rock Night");
    expect(parseSearchText("x".repeat(200))).toHaveLength(60);
  });

  test("nothing useful to search for is no search", () => {
    expect(parseSearchText("")).toBeNull();
    expect(parseSearchText("   ")).toBeNull();
    expect(parseSearchText("a")).toBeNull();
    expect(parseSearchText(null)).toBeNull();
  });
});

describe("foldSearchText", () => {
  test("French accents and capitals do not matter", () => {
    expect(foldSearchText("Défilé des Créateurs ŒUVRE Ça")).toBe("defile des createurs œuvre ca");
  });

  test("Arabic letter variants are the same letter", () => {
    expect(foldSearchText("أمسية إلى آخر مدرسة")).toBe(foldSearchText("امسيه الي اخر مدرسه"));
  });
});

describe("searchPatterns", () => {
  test("every word must match, in any order", () => {
    expect(searchPatterns("Night Rock")).toEqual(["%night%", "%rock%"]);
  });

  test("LIKE wildcards are ordinary characters", () => {
    expect(searchPatterns("100% a_b \\")).toEqual(["%100\\%%", "%a\\_b%", "%\\\\%"]);
  });
});
