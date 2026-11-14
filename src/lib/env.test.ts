import { describe, expect, test } from "vitest";

import { EnvError, parsePublicEnv, parseServerEnv } from "./env";

describe("environment validation", () => {
  test("accepts the minimal valid environment", () => {
    expect(parsePublicEnv({ NEXT_PUBLIC_APP_URL: "https://example.com" })).toMatchObject({
      NEXT_PUBLIC_APP_URL: "https://example.com",
    });
    expect(parseServerEnv({ APP_ENV: "test" })).toMatchObject({ APP_ENV: "test" });
  });

  test("rejects missing required public and server variables", () => {
    expect(() => parsePublicEnv({})).toThrow("NEXT_PUBLIC_APP_URL: is required but not set");
    expect(() => parseServerEnv({})).toThrow("APP_ENV: is required but not set");
    expect(() => parsePublicEnv({ NEXT_PUBLIC_APP_URL: "" })).toThrow(EnvError);
  });

  test("reports malformed variables without exposing their values", () => {
    const invalid = {
      APP_ENV: "test",
      DATABASE_URL: "https://example.com/sensitive-db-value",
      BETTER_AUTH_SECRET: "sensitive-short-secret",
    };
    try {
      parseServerEnv(invalid);
      expect.fail("Malformed variables must be rejected");
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      expect(String(error)).toContain("DATABASE_URL");
      expect(String(error)).toContain("BETTER_AUTH_SECRET");
      expect(String(error)).not.toContain(invalid.DATABASE_URL);
      expect(String(error)).not.toContain(invalid.BETTER_AUTH_SECRET);
    }
    expect(() => parsePublicEnv({ NEXT_PUBLIC_APP_URL: "not-a-url" })).toThrow(EnvError);
  });

  test("treats empty optional service values as unset", () => {
    expect(parseServerEnv({ APP_ENV: "test", DATABASE_URL: "" }).DATABASE_URL).toBeUndefined();
  });

  test("forbids the test sign-in mode in production", () => {
    expect(() => parseServerEnv({ APP_ENV: "production", E2E_TEST_MODE: "true" })).toThrow(
      "must never be enabled in production",
    );
    expect(parseServerEnv({ APP_ENV: "test", E2E_TEST_MODE: "true" }).E2E_TEST_MODE).toBe(true);
    expect(parseServerEnv({ APP_ENV: "production", E2E_TEST_MODE: "false" }).E2E_TEST_MODE).toBe(
      false,
    );
  });
});

test("numeric E2E flag is supported and forbidden in production", () => {
  expect(parseServerEnv({ APP_ENV: "test", E2E_TEST_MODE: "1" }).E2E_TEST_MODE).toBe(true);
  expect(() => parseServerEnv({ APP_ENV: "production", E2E_TEST_MODE: "1" })).toThrow(
    "must never be enabled in production",
  );
});

test("developer credit accepts HTTPS, hides on empty, and rejects unsafe protocols", () => {
  const base = { NEXT_PUBLIC_APP_URL: "https://example.com" };
  expect(
    parsePublicEnv({ ...base, NEXT_PUBLIC_DEVELOPER_URL: "" }).NEXT_PUBLIC_DEVELOPER_URL,
  ).toBeUndefined();
  expect(
    parsePublicEnv({ ...base, NEXT_PUBLIC_DEVELOPER_URL: "https://developer.example.com" })
      .NEXT_PUBLIC_DEVELOPER_URL,
  ).toBe("https://developer.example.com");
  for (const url of ["javascript:alert(1)", "http://developer.example.com", "not-a-url"]) {
    expect(() => parsePublicEnv({ ...base, NEXT_PUBLIC_DEVELOPER_URL: url })).toThrow(EnvError);
  }
});
