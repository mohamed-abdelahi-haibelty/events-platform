"use server";

import { updateTag } from "next/cache";
import { requireAdmin } from "@/lib/authz";
import { eventsListTag, taxonomyTag } from "@/lib/cache/tags";
import { ok } from "@/lib/errors/result";
import { createSafeAction } from "@/lib/safe-action";
import { deleteTaxonomy, saveTaxonomy } from "./admin-service";
import { mergeTaxonomy } from "./merge-service";
import { mergeTaxonomySchema, saveTaxonomySchema, taxonomyItemSchema } from "./schemas";

function refreshTaxonomy() {
  updateTag(taxonomyTag());
  updateTag(eventsListTag());
}

export const saveTaxonomyAction = createSafeAction({
  name: "taxonomy.save",
  schema: saveTaxonomySchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    if (!userId) throw new Error("Guarded action without a user");
    const { db } = await import("@/db");
    const saved = await saveTaxonomy(db, userId, input);
    refreshTaxonomy();
    return ok(saved);
  },
});

export const deleteTaxonomyAction = createSafeAction({
  name: "taxonomy.delete",
  schema: taxonomyItemSchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    if (!userId) throw new Error("Guarded action without a user");
    const { db } = await import("@/db");
    await deleteTaxonomy(db, userId, input);
    refreshTaxonomy();
    return ok(undefined);
  },
});

export const mergeTaxonomyAction = createSafeAction({
  name: "taxonomy.merge",
  schema: mergeTaxonomySchema,
  guard: requireAdmin,
  async handler(input, { userId }) {
    if (!userId) throw new Error("Guarded action without a user");
    const { db } = await import("@/db");
    await mergeTaxonomy(db, userId, input);
    refreshTaxonomy();
    return ok(undefined);
  },
});
