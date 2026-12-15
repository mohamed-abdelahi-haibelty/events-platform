import { describe, expect, test } from "vitest";

import { filterOptions } from "./filter-options";

const ENTRIES = ["a", "b", "c", "d"].map((slug) => ({ id: `id-${slug}`, slug }));
const COUNTS = { "id-b": 2, "id-c": 5, "id-d": 2 };
const options = (selected: string[], showCounts = true) =>
  filterOptions(ENTRIES, {
    label: (entry) => entry.slug.toUpperCase(),
    counts: COUNTS,
    selected,
    showCounts,
  });

describe("filterOptions", () => {
  test("lists the fullest first and leaves out what has no event", () => {
    expect(options([])).toEqual([
      { slug: "c", label: "C", count: 5 },
      { slug: "b", label: "B", count: 2 },
      { slug: "d", label: "D", count: 2 },
    ]);
  });

  test("keeps a selected choice without events, so it can be removed", () => {
    expect(options(["a"]).at(-1)).toEqual({ slug: "a", label: "A", count: 0 });
  });

  test("can leave the numbers out", () => {
    expect(options([], false)[0]).toEqual({ slug: "c", label: "C" });
  });
});
