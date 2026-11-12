import { expect, test, vi } from "vitest";

import { createTestDatabase, getTestDatabaseUrl } from "./db";

test.each([
  undefined,
  "",
  "not-a-url",
  "postgresql://example.neon.tech/events_test",
  "postgresql://localhost/events",
  "postgresql://localhost/events_test?host=example.neon.tech",
])("refuses unsafe disposable database configuration: %s", (value) => {
  vi.stubEnv("TEST_DATABASE_URL", value);
  expect(() => getTestDatabaseUrl()).toThrow(/TEST_DATABASE_URL/);
});

test("accepts the explicitly named loopback test database", () => {
  vi.stubEnv("TEST_DATABASE_URL", "postgresql://127.0.0.1/events_test");
  expect(getTestDatabaseUrl()).toBe("postgresql://127.0.0.1/events_test");
});

test("refuses database names outside its generated namespace", () => {
  expect(() => createTestDatabase("public")).toThrow("Invalid disposable test database");
});
