import type { Database, Transaction } from "./index";
import { appMeta } from "./schema/app-meta";
import { cities, domains, eventTypes, type TaxonomyTable } from "./schema/taxonomy";
import { CITY_SEED, DOMAIN_SEED, EVENT_TYPE_SEED } from "./taxonomy-seed-data";

type SeedList = typeof DOMAIN_SEED;

/** Inserts the missing slugs only; existing rows (and admin edits to them) stay as they are. */
async function seedTaxonomyTable(tx: Transaction, table: TaxonomyTable, entries: SeedList) {
  await tx
    .insert(table)
    .values(
      entries.map((entry, index) => ({
        slug: entry.slug,
        nameFr: entry.fr,
        nameAr: entry.ar,
        nameEn: entry.en,
        position: (index + 1) * 10,
        // The default slugs are stable across deployments.
        wasUsed: true,
      })),
    )
    .onConflictDoNothing({ target: table.slug });
}

/** Idempotent: safe to run on every deployment and to repeat. */
export async function seed(database: Database) {
  await database.transaction(async (tx) => {
    await tx
      .insert(appMeta)
      .values({ key: "foundation", value: "ready" })
      .onConflictDoNothing({ target: appMeta.key });
    await seedTaxonomyTable(tx, domains, DOMAIN_SEED);
    await seedTaxonomyTable(tx, eventTypes, EVENT_TYPE_SEED);
    await seedTaxonomyTable(tx, cities, CITY_SEED);
  });
}
