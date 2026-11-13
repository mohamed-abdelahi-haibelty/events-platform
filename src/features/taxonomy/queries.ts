import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import { cities, domains, eventTypes, type TaxonomyTable } from "@/db/schema/taxonomy";
import { taxonomyTag } from "@/lib/cache/tags";
import { TAXONOMY } from "@/lib/config";

import { resolveMerged, type TaxonomyKind } from "./lib/merge";
import type { TaxonomyNames } from "./lib/names";

/** One domain, event type or city as pages see it. Pick the name with `localizedName`. */
export type TaxonomyEntry = { id: string; slug: string; names: TaxonomyNames };

const TABLES: Readonly<Record<TaxonomyKind, TaxonomyTable>> = {
  domain: domains,
  event_type: eventTypes,
  city: cities,
};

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

async function selectActive(table: TaxonomyTable): Promise<TaxonomyEntry[]> {
  const db = await getDatabase();
  const rows = await db
    .select(columns(table))
    .from(table)
    .where(and(eq(table.isActive, true), isNull(table.mergedIntoId)))
    .orderBy(asc(table.position), asc(table.slug))
    .limit(TAXONOMY.maxEntriesPerList);
  return rows.map(({ id, slug, fr, ar, en }) => ({ id, slug, names: { fr, ar, en } }));
}

/** Active domains in display order. Cached until the taxonomy tag is invalidated. */
export async function listDomains(): Promise<TaxonomyEntry[]> {
  "use cache";
  cacheTag(taxonomyTag());
  cacheLife("max");
  return selectActive(domains);
}

/** Active event types in display order. Cached until the taxonomy tag is invalidated. */
export async function listEventTypes(): Promise<TaxonomyEntry[]> {
  "use cache";
  cacheTag(taxonomyTag());
  cacheLife("max");
  return selectActive(eventTypes);
}

/** Active cities in display order. Cached until the taxonomy tag is invalidated. */
export async function listCities(): Promise<TaxonomyEntry[]> {
  "use cache";
  cacheTag(taxonomyTag());
  cacheLife("max");
  return selectActive(cities);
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
  const table = TABLES[kind];
  const db = await getDatabase();
  const rows = await db
    .select({ ...columns(table), isActive: table.isActive, mergedIntoId: table.mergedIntoId })
    .from(table)
    .orderBy(asc(table.slug))
    .limit(TAXONOMY.maxEntriesPerList);
  const resolution = resolveMerged(slug, rows);
  if (resolution.status === "not_found") return null;
  const { id, slug: currentSlug, fr, ar, en, isActive } = resolution.entry;
  return {
    entry: { id, slug: currentSlug, names: { fr, ar, en }, isActive },
    isRedirect: resolution.isRedirect,
  };
}
