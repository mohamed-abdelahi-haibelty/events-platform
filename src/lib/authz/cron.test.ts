import { expect, test } from "vitest";

import { isCronAuthorized } from "./cron";

const secret = "a-long-cron-secret-value";

test("accepts only the exact bearer secret", () => {
  expect(isCronAuthorized(`Bearer ${secret}`, secret)).toBe(true);
  expect(isCronAuthorized(null, secret)).toBe(false);
  expect(isCronAuthorized(secret, secret)).toBe(false);
  expect(isCronAuthorized(`Bearer ${secret}x`, secret)).toBe(false);
  expect(isCronAuthorized("Bearer ", secret)).toBe(false);
});

test("refuses everything when no secret is configured", () => {
  expect(isCronAuthorized("Bearer undefined", undefined)).toBe(false);
  expect(isCronAuthorized("Bearer ", "")).toBe(false);
});
