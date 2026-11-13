import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase } from "../helpers/db";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";
import { seed } from "@/db/seed-data";

const database = createTestDatabase(inject("databaseName"));

beforeEach(() => database.reset());
afterAll(() => database.close());

const tables = { domains, eventTypes, cities } as const;

describe("taxonomy seed", () => {
  test("running the seed twice creates each entry exactly once", async () => {
    await seed(database.db);
    await seed(database.db);
    for (const [table, expected] of [
      [domains, 14],
      [eventTypes, 9],
      [cities, 14],
    ] as const) {
      const rows = await database.db
        .select({ slug: table.slug })
        .from(table)
        .orderBy(asc(table.slug))
        .limit(100);
      expect(rows).toHaveLength(expected);
      expect(new Set(rows.map((row) => row.slug)).size).toBe(expected);
    }
  });

  test("every seeded entry has a French, Arabic and English name", async () => {
    await seed(database.db);
    for (const table of Object.values(tables)) {
      const rows = await database.db
        .select({ fr: table.nameFr, ar: table.nameAr, en: table.nameEn })
        .from(table)
        .limit(100);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.fr.trim()).not.toBe("");
        expect(row.en.trim()).not.toBe("");
        expect(row.ar).toMatch(/[؀-ۿ]/);
      }
    }
  });

  test("re-seeding keeps an administrator's later changes", async () => {
    await seed(database.db);
    await database.db
      .update(cities)
      .set({ nameFr: "Nouakchott (capitale)", isActive: false })
      .where(eq(cities.slug, "nouakchott"));
    await seed(database.db);
    const [row] = await database.db
      .select({ name: cities.nameFr, isActive: cities.isActive })
      .from(cities)
      .where(eq(cities.slug, "nouakchott"))
      .limit(1);
    expect(row).toEqual({ name: "Nouakchott (capitale)", isActive: false });
  });
});

describe("taxonomy constraints", () => {
  const entry = { nameFr: "Forum", nameAr: "منتدى", nameEn: "Forum" };

  test("rejects an empty or blank name in any language", async () => {
    for (const blank of [{ nameFr: " " }, { nameAr: "" }, { nameEn: "  " }]) {
      await expect(
        database.db.insert(eventTypes).values({ ...entry, slug: "forum", ...blank }),
      ).rejects.toThrow();
    }
  });

  test("rejects a slug that is not lower-case words joined by hyphens", async () => {
    for (const slug of ["Forum", "forum--a", "-forum", "forum ", "fôrum", ""]) {
      await expect(database.db.insert(eventTypes).values({ ...entry, slug })).rejects.toThrow();
    }
  });

  test("rejects a duplicate slug and an entry merged into itself", async () => {
    const [row] = await database.db
      .insert(eventTypes)
      .values({ ...entry, slug: "forum" })
      .returning({ id: eventTypes.id });
    await expect(
      database.db.insert(eventTypes).values({ ...entry, slug: "forum" }),
    ).rejects.toThrow();
    await expect(
      database.db
        .update(eventTypes)
        .set({ mergedIntoId: row?.id ?? null })
        .where(eq(eventTypes.slug, "forum")),
    ).rejects.toThrow();
  });

  test("a merge target cannot be deleted while an entry points at it", async () => {
    const [target] = await database.db
      .insert(domains)
      .values({ ...entry, slug: "sante" })
      .returning({ id: domains.id });
    await database.db
      .insert(domains)
      .values({ ...entry, slug: "medecine", mergedIntoId: target?.id ?? null });
    await expect(database.db.delete(domains).where(eq(domains.slug, "sante"))).rejects.toThrow();
    const count = await database.db.execute<{ n: number }>(
      sql`select count(*)::int as n from domains`,
    );
    expect(count.rows[0]?.n).toBe(2);
  });
});

vi.mock("server-only", () => ({}));
