import { expect, test } from "vitest";

import { signInFallback } from "./destination";

test("an administrator lands on the console after signing in", () =>
  expect(signInFallback("admin")).toBe("/admin"));

test("everyone else lands on their profile", () => expect(signInFallback("user")).toBe("/profile"));
