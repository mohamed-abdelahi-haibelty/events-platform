import { expect, test } from "vitest";

test("temporary probe proves a failing test makes CI red", () => {
  expect(true).toBe(false);
});
