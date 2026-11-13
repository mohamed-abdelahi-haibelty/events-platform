import { expect, test } from "vitest";
import { safeRedirect } from "./safe-redirect";

test.each(["/fr/profil", "/ar/registrations?tab=past", "/en/events#today"])(
  "accepts local path %s",
  (path) => {
    expect(safeRedirect(path, "/fr")).toBe(path);
  },
);
test.each([
  undefined,
  "",
  "https://evil.test",
  "https://example.com/fr",
  "//evil.test",
  "/\\evil.test",
  "/%2f%2fevil.test",
  "/%5cevil.test",
  "javascript:alert(1)",
  "/\nevil.test",
  "/%252f%252fevil.test",
])("refuses unsafe redirect %s", (path) => {
  expect(safeRedirect(path, "/fr")).toBe("/fr");
});
