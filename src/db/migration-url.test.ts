import { expect, test, vi } from "vitest";

import { getMigrationUrl } from "./migration-url";

test("requires the direct migration variable without falling back", () => {
  vi.stubEnv("DATABASE_URL_UNPOOLED", "");
  expect(() => getMigrationUrl()).toThrow("DATABASE_URL_UNPOOLED");
});

test("rejects pooled migration connections", () => {
  vi.stubEnv("DATABASE_URL_UNPOOLED", "postgresql://example-pooler.neon.tech/example");
  expect(() => getMigrationUrl()).toThrow("without -pooler");
});

test("accepts direct Postgres connections", () => {
  vi.stubEnv("DATABASE_URL_UNPOOLED", "postgresql://localhost/example");
  expect(getMigrationUrl()).toBe("postgresql://localhost/example");
});
