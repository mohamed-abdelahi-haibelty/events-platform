import type { Database } from "@/db";
import { cardTemplates } from "@/db/schema/card-templates";

import { STANDARD_CARD_TEMPLATE } from "./lib/template";

/**
 * The approved standard card template, in every environment (production included).
 * Idempotent: the partial unique index allows one standard row, an existing one is kept.
 */
export async function seedCardTemplates(db: Database) {
  await db
    .insert(cardTemplates)
    .values({
      kind: "standard",
      name: STANDARD_CARD_TEMPLATE.name,
      config: STANDARD_CARD_TEMPLATE.config,
      status: "approved",
    })
    .onConflictDoNothing();
}
