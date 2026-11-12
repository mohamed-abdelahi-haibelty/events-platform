import { sql } from "drizzle-orm";
import { afterAll, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { withMigrationLock } from "@/db/migration-lock";

const database = createTestDatabase(inject("databaseName"));
afterAll(() => database.close());

test("schema cloning waits for migrations and a failed callback releases the lock", async () => {
  const { promise: acquired, resolve: hasAcquired } = Promise.withResolvers<void>();
  const { promise: hold, resolve: release } = Promise.withResolvers<void>();
  const first = withMigrationLock(database.db.$client, async () => {
    hasAcquired();
    await hold;
    throw new Error("migration failed");
  });
  // Attach the rejection handler before releasing the callback.
  const rejected = expect(first).rejects.toThrow("migration failed");
  await acquired;
  let hasEntered = false;
  const second = withMigrationLock(database.db.$client, async () => {
    hasEntered = true;
    return "cloned";
  });
  try {
    await vi.waitFor(async () => {
      const result = await database.db.execute<{ waiting: boolean }>(sql`
        select exists (
          select 1 from pg_locks
          where locktype = 'advisory' and not granted
          and database = (select oid from pg_database where datname = current_database())
        ) as waiting
      `);
      expect(result.rows[0]?.waiting).toBe(true);
      expect(hasEntered).toBe(false);
    });
  } finally {
    release();
  }
  await rejected;
  await expect(second).resolves.toBe("cloned");
});
