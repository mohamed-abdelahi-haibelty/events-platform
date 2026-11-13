import { afterAll, beforeEach, expect, inject, test } from "vitest";
import { createTestDatabase } from "../helpers/db";
import { consumeRateLimit } from "@/lib/rate-limit";

const database = createTestDatabase(inject("databaseName"));
beforeEach(() => database.reset());
afterAll(() => database.close());

test("30 concurrent requests grant exactly the configured 5 slots", async () => {
  const now = new Date("2026-11-13T10:00:00Z");
  const results = await Promise.all(
    Array.from({ length: 30 }, () => consumeRateLimit(database.db, "test:key", 5, 60, now)),
  );
  expect(results.filter((result) => result.allowed)).toHaveLength(5);
  expect(
    results.filter((result) => !result.allowed).every((result) => result.retryAfter === 60),
  ).toBe(true);
  expect(
    (await consumeRateLimit(database.db, "test:key", 5, 60, new Date(now.getTime() + 60_000)))
      .allowed,
  ).toBe(true);
});
