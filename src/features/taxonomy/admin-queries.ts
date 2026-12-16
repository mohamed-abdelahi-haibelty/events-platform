import "server-only";
import { asc, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/authz";
import { TAXONOMY } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { usageColumns } from "./admin-service";
import type { TaxonomyKind } from "./lib/merge";
import { readTaxonomyMerge } from "./merge-service";
import { taxonomyTables } from "./tables";

export async function listAdminTaxonomy(kind: TaxonomyKind) {
  const access = await requireAdmin();
  if (!access.ok) throw new AppError(access.code);
  const { db } = await import("@/db");
  const { table } = taxonomyTables[kind];
  return db
    .select({
      id: table.id,
      slug: table.slug,
      nameFr: table.nameFr,
      nameAr: table.nameAr,
      nameEn: table.nameEn,
      position: table.position,
      isActive: table.isActive,
      wasUsed: table.wasUsed,
      mergedIntoId: table.mergedIntoId,
      ...usageColumns(db, kind),
    })
    .from(table)
    .where(eq(table.isDeleted, false))
    .orderBy(asc(table.position), asc(table.slug))
    .limit(TAXONOMY.maxEntriesPerList);
}
export type AdminTaxonomyItem = Awaited<ReturnType<typeof listAdminTaxonomy>>[number];

/** How many entries each list holds, for its tab. */
export async function countAdminTaxonomy(): Promise<Record<TaxonomyKind, number>> {
  const access = await requireAdmin();
  if (!access.ok) throw new AppError(access.code);
  const { db } = await import("@/db");
  const count = (kind: TaxonomyKind) => {
    const { table } = taxonomyTables[kind];
    return db.$count(table, eq(table.isDeleted, false));
  };
  const [domain, event_type, city] = await Promise.all([
    count("domain"),
    count("event_type"),
    count("city"),
  ]);
  return { domain, event_type, city };
}

export async function getAdminTaxonomyMerge(input: Parameters<typeof readTaxonomyMerge>[1]) {
  const access = await requireAdmin();
  if (!access.ok) throw new AppError(access.code);
  const { db } = await import("@/db");
  return readTaxonomyMerge(db, input);
}
