import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, inject, test, vi } from "vitest";

import { createTestDatabase, getTestDatabaseUrl } from "../helpers/db";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";
import { seed } from "@/db/seed-data";

vi.mock("server-only", () => ({}));
// The cache directives only work inside a Next.js build; here the reads run directly.
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined }));

const database = createTestDatabase(inject("databaseName"));
// The queries use the application pool: point it at this run's disposable database.
const testUrl = new URL(getTestDatabaseUrl());
testUrl.pathname = `/${inject("databaseName")}`;
vi.stubEnv("DATABASE_URL", testUrl.toString());
vi.stubEnv("APP_ENV", "test");
const queries = await import("@/features/taxonomy/queries");
const { db: applicationDb } = await import("@/db");

beforeEach(() => database.reset());
afterAll(() => Promise.all([database.close(), applicationDb.$client.end()]));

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

describe("taxonomy queries", () => {
  const names = (fr: string) => ({ nameFr: fr, nameAr: `ع ${fr}`, nameEn: `${fr} (en)` });

  test("lists only active, unmerged entries in position order", async () => {
    const [target] = await database.db
      .insert(cities)
      .values({ slug: "rosso", ...names("Rosso"), position: 30 })
      .returning({ id: cities.id });
    await database.db.insert(cities).values([
      { slug: "atar", ...names("Atar"), position: 20 },
      { slug: "kiffa", ...names("Kiffa"), position: 10 },
      { slug: "aleg", ...names("Aleg"), position: 20 },
      { slug: "nema", ...names("Néma"), position: 5, isActive: false },
      {
        slug: "rosso-ville",
        ...names("Rosso ville"),
        position: 1,
        mergedIntoId: target?.id ?? null,
      },
    ]);
    const list = await queries.listCities();
    expect(list.map((city) => city.slug)).toEqual(["kiffa", "aleg", "atar", "rosso"]);
    expect(list[0]).toEqual({
      id: expect.any(String),
      slug: "kiffa",
      names: { fr: "Kiffa", ar: "ع Kiffa", en: "Kiffa (en)" },
    });
  });

  test("each list reads its own table", async () => {
    await seed(database.db);
    const [domainList, typeList, cityList] = await Promise.all([
      queries.listDomains(),
      queries.listEventTypes(),
      queries.listCities(),
    ]);
    expect(domainList.map((entry) => entry.slug).slice(0, 2)).toEqual([
      "education-formation",
      "emploi-carrieres",
    ]);
    expect(typeList).toHaveLength(9);
    expect(cityList.at(-1)?.slug).toBe("en-ligne");
  });

  test("a merged slug resolves to its target with a redirect", async () => {
    const [target] = await database.db
      .insert(domains)
      .values({ slug: "sante", ...names("Santé") })
      .returning({ id: domains.id });
    await database.db
      .insert(domains)
      .values({ slug: "medecine", ...names("Médecine"), mergedIntoId: target?.id ?? null });

    expect(await queries.getBySlug("domain", "medecine")).toEqual({
      entry: {
        id: target?.id,
        slug: "sante",
        names: { fr: "Santé", ar: "ع Santé", en: "Santé (en)" },
        isActive: true,
      },
      isRedirect: true,
    });
    expect(await queries.getBySlug("domain", "sante")).toMatchObject({
      entry: { slug: "sante" },
      isRedirect: false,
    });
    expect(await queries.getBySlug("domain", "inconnu")).toBeNull();
    expect(await queries.getBySlug("city", "sante")).toBeNull();
  });

  test("an inactive entry is still found by slug, marked inactive", async () => {
    await database.db
      .insert(eventTypes)
      .values({ slug: "gala", ...names("Gala"), isActive: false });
    expect(await queries.getBySlug("event_type", "gala")).toMatchObject({
      entry: { slug: "gala", isActive: false },
      isRedirect: false,
    });
  });
});
