import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { getTestDatabaseUrl } from "../helpers/db";
import { DOMAIN_SEED, EVENT_TYPE_SEED } from "../../src/db/taxonomy-seed-data";
import { cities } from "../../src/db/schema/taxonomy";

function openDatabase() {
  if (process.env.BASE_URL && !process.env.DATABASE_URL)
    throw new Error("Set the isolated test deployment DATABASE_URL");
  const pool = new Pool({
    connectionString: process.env.BASE_URL ? process.env.DATABASE_URL : getTestDatabaseUrl(),
    max: 1,
  });
  return { db: drizzle(pool), close: () => pool.end() };
}

test("taxonomy is not read from the database again after the first cached call", async ({
  page,
}) => {
  const city = page.locator('[data-list="cities"] [data-slug="nouakchott"]');
  await page.goto("/fr/dev/taxonomy");
  await expect(city).toHaveText("Nouakchott");
  for (const [list, seed] of [
    ["domains", DOMAIN_SEED],
    ["event-types", EVENT_TYPE_SEED],
  ] as const) {
    const expected = seed
      .map(({ slug }) => `[data-list="${list}"] [data-slug="${slug}"]`)
      .join(", ");
    await expect(page.locator(expected)).toHaveCount(seed.length);
  }

  const { db, close } = openDatabase();
  try {
    // A change the cache does not know about (no tag invalidation): the page must keep
    // showing the cached names, which proves no new query ran.
    await db
      .update(cities)
      .set({ nameFr: "Nouakchott (modifié)", nameAr: "نواكشوط (معدل)" })
      .where(eq(cities.slug, "nouakchott"));
    await page.reload();
    await expect(city).toHaveText("Nouakchott");
    await page.goto("/ar/dev/taxonomy");
    await expect(city).toHaveText("نواكشوط");
    await page.goto("/en/dev/taxonomy");
    await expect(page.locator('[data-list="cities"] [data-slug="en-ligne"]')).toHaveText("Online");
  } finally {
    await db
      .update(cities)
      .set({ nameFr: "Nouakchott", nameAr: "نواكشوط" })
      .where(eq(cities.slug, "nouakchott"));
    await close();
  }
});
