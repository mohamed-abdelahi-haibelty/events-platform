import { expect, test } from "vitest";
import { requireAuthEnv } from "./deployment-env";
import { TURNSTILE_TEST_SECRET, TURNSTILE_TEST_SITE_KEY } from "./turnstile";
test("production rejects test Turnstile keys and missing authentication configuration", () => {
  expect(() => requireAuthEnv({ APP_ENV: "production" })).toThrow();
  expect(() =>
    requireAuthEnv({
      APP_ENV: "production",
      BETTER_AUTH_SECRET: "x".repeat(40),
      BETTER_AUTH_URL: "https://example.test",
      TURNSTILE_SECRET_KEY: TURNSTILE_TEST_SECRET,
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: TURNSTILE_TEST_SITE_KEY,
    }),
  ).toThrow("test keys");
});
