import "server-only";

import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import { type TaxonomyTable } from "@/db/schema/taxonomy";
import { taxonomyTag } from "@/lib/cache/tags";
import { TAXONOMY } from "@/lib/config";

import type { TaxonomyKind } from "./lib/merge";
import { taxonomyTables } from "./tables";
import type { TaxonomyNames } from "./lib/names";

/** One domain, event type or city as pages see it. Pick the name with `localizedName`. */
export type TaxonomyEntry = { id: string; slug: string; names: TaxonomyNames };

function columns(table: TaxonomyTable) {
  return {
    id: table.id,
    slug: table.slug,
    fr: table.nameFr,
    ar: table.nameAr,
    en: table.nameEn,
  };
}

// The client is imported on first use: importing it at module load would require a
// database URL in every build, including pages that never call these functions.
async function getDatabase() {
  return (await import("@/db")).db;
}

async function selectEntries(
  table: TaxonomyTable,
  includeInactive: boolean,
): Promise<TaxonomyEntry[]> {
  const db = await getDatabase();
  const rows = await db
    .select(columns(table))
    .from(table)
    .where(
      and(
        includeInactive ? undefined : eq(table.isActive, true),
        isNull(table.mergedIntoId),
        eq(table.isDeleted, false),
      ),
    )
    .orderBy(asc(table.position), asc(table.slug))
    .limit(TAXONOMY.maxEntriesPerList);
  return rows.map(({ id, slug, fr, ar, en }) => ({ id, slug, names: { fr, ar, en } }));
}

/** Active domains in display order. Cached until the taxonomy tag is invalidated. */
export async function listDomains(includeInactive = false): Promise<TaxonomyEntry[]> {
  "use cache";
  cacheTag(taxonomyTag());
  cacheLife("max");
  return selectEntries(taxonomyTables.domain.table, includeInactive);
}

/** Active event types in display order. Cached until the taxonomy tag is invalidated. */
export async function listEventTypes(includeInactive = false): Promise<TaxonomyEntry[]> {
  "use cache";
  cacheTag(taxonomyTag());
  cacheLife("max");
  return selectEntries(taxonomyTables.event_type.table, includeInactive);
}

/** Active cities in display order. Cached until the taxonomy tag is invalidated. */
export async function listCities(includeInactive = false): Promise<TaxonomyEntry[]> {
  "use cache";
  cacheTag(taxonomyTag());
  cacheLife("max");
  return selectEntries(taxonomyTables.city.table, includeInactive);
}

export type TaxonomyLookup = {
  entry: TaxonomyEntry & { isActive: boolean };
  /** True when the slug belonged to an entry merged into `entry`: redirect to its slug. */
  isRedirect: boolean;
};

/**
 * The entry a slug stands for, following merges, or null. Inactive entries are
 * returned with `isActive: false`, so the caller decides how to show them.
 */
export async function getBySlug(kind: TaxonomyKind, slug: string): Promise<TaxonomyLookup | null> {
  "use cache";
  cacheTag(taxonomyTag());
  cacheLife("max");
  const { table } = taxonomyTables[kind];
  const db = await getDatabase();
  const { rows } = await db.execute<{
    id: string;
    slug: string;
    fr: string;
    ar: string;
    en: string;
    active: boolean;
    depth: number;
  }>(sql`
    with recursive chain as (
      select id, slug, name_fr, name_ar, name_en, is_active, merged_into_id, 0 as depth
      from ${table} where slug = ${slug} and not is_deleted
      union all
      select next.id, next.slug, next.name_fr, next.name_ar, next.name_en,
        next.is_active, next.merged_into_id, chain.depth + 1
      from chain join ${table} as next on next.id = chain.merged_into_id
      where chain.depth < ${TAXONOMY.maxEntriesPerList} and not next.is_deleted
    )
    select id, slug, name_fr as fr, name_ar as ar, name_en as en, is_active as active, depth
    from chain where merged_into_id is null limit 1
  `);
  const row = rows[0];
  if (!row) return null;
  return {
    entry: {
      id: row.id,
      slug: row.slug,
      names: { fr: row.fr, ar: row.ar, en: row.en },
      isActive: row.active,
    },
    isRedirect: row.depth > 0,
  };
}
