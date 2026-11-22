import { expect } from "@playwright/test";
import { eq } from "drizzle-orm";

import { DOMAIN_SEED, EVENT_TYPE_SEED } from "../../src/db/taxonomy-seed-data";
import { cities } from "../../src/db/schema/taxonomy";

import { test } from "./helpers/taxonomy-fixture";

test("taxonomy is not read from the database again after the first cached call", async ({
  page,
  taxonomyDb: db,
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
  }
});
