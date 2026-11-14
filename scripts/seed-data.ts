import type { Database } from "@/db";
import { seed as seedTaxonomy } from "@/db/seed-data";
import { seedCatalogue } from "@/features/events/seed";

/** CLI composition root; infrastructure never imports feature business rules. */
export async function seed(db: Database) {
  await seedTaxonomy(db);
  await seedCatalogue(db);
}
