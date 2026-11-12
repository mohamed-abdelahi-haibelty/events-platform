import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, inject, test, vi } from "vitest";

import { createTestDatabase, getTestDatabaseUrl } from "../helpers/db";
import { appMeta } from "@/db/schema/app-meta";
import { seed } from "@/db/seed-data";

vi.mock("server-only", () => ({}));
const database = createTestDatabase(inject("databaseSchema"));
// Keep the module's default pool on the disposable database too.
const testUrl = new URL(getTestDatabaseUrl());
testUrl.searchParams.set("options", `-c search_path=${inject("databaseSchema")},public`);
vi.stubEnv("DATABASE_URL", testUrl.toString());
vi.stubEnv("APP_ENV", "test");
const { db: applicationDb, withTransaction } = await import("@/db");

beforeEach(() => database.reset());
afterAll(() => Promise.all([database.close(), applicationDb.$client.end()]));

test("migrates an empty schema with metadata constraints and pg_trgm", async () => {
  const [row] = await database.db
    .insert(appMeta)
    .values({ key: "probe", value: "ready" })
    .returning();
  expect(row).toMatchObject({ key: "probe", value: "ready" });
  expect(row?.id).toMatch(/^[0-9a-f-]{14}7[0-9a-f-]{21}$/);
  expect(row?.createdAt).toBeInstanceOf(Date);
  expect(row?.updatedAt).toBeInstanceOf(Date);
  await expect(
    database.db.insert(appMeta).values({ key: "probe", value: "duplicate" }),
  ).rejects.toThrow();
  const extensions = await database.db.execute(
    sql`select extname from pg_extension where extname = 'pg_trgm'`,
  );
  expect(extensions.rows).toEqual([{ extname: "pg_trgm" }]);
});

test("commits the transaction and returns its callback result", async () => {
  const result = await withTransaction(async (tx) => {
    await tx.insert(appMeta).values({ key: "commit", value: "done" });
    return "committed";
  });
  expect(result).toBe("committed");
  expect(await database.db.select({ key: appMeta.key }).from(appMeta).limit(2)).toEqual([
    { key: "commit" },
  ]);
});

test("rolls back every write when the transaction callback throws", async () => {
  await database.db.insert(appMeta).values({ key: "existing", value: "before" });
  await expect(
    withTransaction(async (tx) => {
      await tx.update(appMeta).set({ value: "after" }).where(eq(appMeta.key, "existing"));
      await tx.insert(appMeta).values({ key: "new", value: "never committed" });
      throw new Error("abort transaction");
    }),
  ).rejects.toThrow("abort transaction");
  expect(
    await database.db
      .select({ key: appMeta.key, value: appMeta.value })
      .from(appMeta)
      .orderBy(appMeta.key)
      .limit(3),
  ).toEqual([{ key: "existing", value: "before" }]);
});

test("only one concurrent conditional update claims the last slot", async () => {
  await database.db.insert(appMeta).values({ key: "slot", value: "available" });
  const { promise: holdFirst, resolve: releaseFirst } = Promise.withResolvers<void>();
  const { promise: hasUpdated, resolve: firstUpdated } = Promise.withResolvers<void>();
  const { promise: secondStarted, resolve: secondReady } = Promise.withResolvers<number>();
  const claim = async (hold: boolean) =>
    withTransaction(async (tx) => {
      if (!hold) {
        const result = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
        const pid = result.rows[0]?.pid;
        if (!pid) throw new Error("Missing backend pid");
        secondReady(pid);
      }
      const rows = await tx
        .update(appMeta)
        .set({ value: "claimed" })
        .where(and(eq(appMeta.key, "slot"), eq(appMeta.value, "available")))
        .returning({ key: appMeta.key });
      if (hold) {
        firstUpdated();
        await holdFirst;
      }
      return rows;
    });
  const first = claim(true);
  await hasUpdated;
  const second = claim(false);
  try {
    const pid = await secondStarted;
    // Keep the first transaction open until Postgres reports actual lock contention.
    await vi.waitFor(
      async () => {
        const waiting = await database.db.execute<{ blocked: boolean }>(sql`
        select cardinality(pg_blocking_pids(${pid}::int)) > 0 as blocked
      `);
        expect(waiting.rows[0]?.blocked).toBe(true);
      },
      { timeout: 2_000, interval: 10 },
    );
  } finally {
    releaseFirst();
  }
  const results = await Promise.all([first, second]);
  expect(results.map((rows) => rows.length).sort()).toEqual([0, 1]);
  expect(await database.db.select({ value: appMeta.value }).from(appMeta).limit(1)).toEqual([
    { value: "claimed" },
  ]);
});

test("seeding twice keeps one metadata marker", async () => {
  await seed(database.db);
  await seed(database.db);
  expect(
    await database.db.select({ key: appMeta.key, value: appMeta.value }).from(appMeta).limit(2),
  ).toEqual([{ key: "foundation", value: "ready" }]);
});

test("Drizzle updates mutable timestamps while preserving creation time", async () => {
  const old = new Date("2020-01-01T00:00:00Z");
  await database.db
    .insert(appMeta)
    .values({ key: "time", value: "before", createdAt: old, updatedAt: old });
  const [row] = await database.db
    .update(appMeta)
    .set({ value: "after" })
    .where(eq(appMeta.key, "time"))
    .returning();
  expect(row?.createdAt).toEqual(old);
  expect(row?.updatedAt.getTime()).toBeGreaterThan(old.getTime());
});

test("the application readiness probe can read the migrated test schema", async () => {
  const { getDatabaseHealth } = await import("@/db/health");
  expect(await getDatabaseHealth()).toBe(true);
  const result = await database.db.execute<{ name: string }>(sql`select current_schema() as name`);
  expect(result.rows[0]?.name).toBe(inject("databaseSchema"));
});
