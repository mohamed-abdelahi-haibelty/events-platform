import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, expect, inject, test } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { readMigrationHistory, restoreMigrationHistory } from "@/db/preview-history";

const database = createTestDatabase(inject("databaseName"));
afterAll(() => database.close());

test("restores only migration metadata into an empty schema clone", async () => {
  const history = await readMigrationHistory(database.db);
  expect(history.length).toBeGreaterThan(0);
  await database.db.transaction(async (tx) => {
    await tx.execute(sql`delete from drizzle.__drizzle_migrations`);
    await restoreMigrationHistory(tx, history);
  });
  expect(await readMigrationHistory(database.db)).toEqual(history);
  // The copied schema already contains app_meta: replaying its CREATE TABLE would fail.
  await migrate(database.db, { migrationsFolder: "./src/db/migrations" });
});

test("refuses to baseline a database whose history already exists", async () => {
  const history = await readMigrationHistory(database.db);
  await expect(
    database.db.transaction((tx) => restoreMigrationHistory(tx, history)),
  ).rejects.toThrow("Preview migration history must be empty");
  expect(await readMigrationHistory(database.db)).toEqual(history);
});

test("rejects migration history that does not match the committed SQL", async () => {
  const history = await readMigrationHistory(database.db);
  await expect(
    database.db.transaction(async (tx) => {
      await tx.execute(sql`delete from drizzle.__drizzle_migrations`);
      await restoreMigrationHistory(tx, [{ hash: "0".repeat(64), created_at: "1" }]);
    }),
  ).rejects.toThrow("Production migration history differs from the committed migrations");
  expect(await readMigrationHistory(database.db)).toEqual(history);
});
