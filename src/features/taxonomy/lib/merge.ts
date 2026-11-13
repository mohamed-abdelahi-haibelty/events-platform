export const TAXONOMY_KINDS = ["domain", "event_type", "city"] as const;
export type TaxonomyKind = (typeof TAXONOMY_KINDS)[number];

type MergeLink = { id: string; mergedIntoId: string | null };

export type MergeResolution<T> =
  { status: "found"; entry: T; isRedirect: boolean } | { status: "not_found" };

/**
 * Finds the entry a slug stands for today. A merged entry's slug resolves to the entry
 * it was merged into (following successive merges), flagged so the page redirects.
 */
export function resolveMerged<T extends MergeLink & { slug: string }>(
  slug: string,
  entries: readonly T[],
): MergeResolution<T> {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  let current = entries.find((entry) => entry.slug === slug);
  const visited = new Set<string>();
  while (current?.mergedIntoId) {
    if (visited.has(current.id)) throw new Error("Taxonomy merge cycle in stored data.");
    visited.add(current.id);
    current = byId.get(current.mergedIntoId);
  }
  if (!current) return { status: "not_found" };
  return { status: "found", entry: current, isRedirect: visited.size > 0 };
}

export type MergeRefusal =
  "same_entry" | "not_found" | "different_kind" | "source_merged" | "cycle" | "target_merged";

export type MergePlan =
  | { ok: true; kind: TaxonomyKind; sourceId: string; targetId: string }
  | { ok: false; reason: MergeRefusal };

/**
 * Validates merging `sourceId` into `targetId`: two different, existing entries of the
 * same kind, neither already merged, and no path from the target back to the source.
 */
export function planMerge(
  sourceId: string,
  targetId: string,
  entries: readonly (MergeLink & { kind: TaxonomyKind })[],
): MergePlan {
  if (sourceId === targetId) return { ok: false, reason: "same_entry" };
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const source = byId.get(sourceId);
  const target = byId.get(targetId);
  if (!source || !target) return { ok: false, reason: "not_found" };
  if (source.kind !== target.kind) return { ok: false, reason: "different_kind" };
  if (source.mergedIntoId) return { ok: false, reason: "source_merged" };
  if (leadsTo(target, sourceId, byId)) return { ok: false, reason: "cycle" };
  if (target.mergedIntoId) return { ok: false, reason: "target_merged" };
  return { ok: true, kind: source.kind, sourceId, targetId };
}

function leadsTo(start: MergeLink, id: string, byId: ReadonlyMap<string, MergeLink>): boolean {
  const visited = new Set<string>();
  for (let current: MergeLink | undefined = start; current;) {
    if (current.id === id) return true;
    if (!current.mergedIntoId || visited.has(current.id)) return false;
    visited.add(current.id);
    current = byId.get(current.mergedIntoId);
  }
  return false;
}
