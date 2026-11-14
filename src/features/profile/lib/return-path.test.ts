import { expect, test } from "vitest";
import { profileReturnPath } from "./return-path";
test.each([
  "/en/welcome",
  "/fr/bienvenue?step=interests",
  "/welcome",
  "//evil.test",
  "https://evil.test",
])("prevents unsafe or recursive onboarding return: %s", (value) => {
  expect(profileReturnPath(value, "/en/profile")).toBe("/en/profile");
});
test("preserves local paths, queries and fragments", () => {
  expect(profileReturnPath("/ar/registrations?from=event#today", "/ar/profile")).toBe(
    "/ar/registrations?from=event#today",
  );
});
