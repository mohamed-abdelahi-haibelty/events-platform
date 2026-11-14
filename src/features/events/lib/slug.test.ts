import { expect, test } from "vitest";
import { generateEventSlug, resolveEventSlug } from "./slug";
test("primary title is normalized, Arabic preserved, suffix disambiguates", () => {
  expect(generateEventSlug("  Économie & Formation ! ", "a12bc3")).toBe(
    "economie-formation-a12bc3",
  );
  expect(generateEventSlug("منتدى الأعمال", "d34ef5")).toBe("منتدى-الأعمال-d34ef5");
  expect(generateEventSlug("!!!", "a12bc3")).toBe("event-a12bc3");
});
test("invalid suffix cannot inject path syntax", () =>
  expect(() => generateEventSlug("Forum", "../x")).toThrow());
test("frozen even when no longer published; drafts can change with their title", () => {
  expect(resolveEventSlug({ slug: "old-a12bc3", publishedAt: new Date() }, "New", "d34ef5")).toBe(
    "old-a12bc3",
  );
  expect(resolveEventSlug({ slug: "old-a12bc3", publishedAt: null }, "New", "d34ef5")).toBe(
    "new-d34ef5",
  );
});
