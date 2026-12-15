import type { FilterOption } from "../components/filter-fields";

type Entry = { id: string; slug: string };

/**
 * The choices of one filter: those with events, the fullest first (taxonomy order on a
 * tie). A choice without any event is left out, unless it is already selected. The
 * numbers count the whole view, whatever else is selected; `showCounts` is off where
 * they would not describe the list (the for-you view).
 */
export function filterOptions<T extends Entry>(
  entries: readonly T[],
  {
    label,
    counts,
    selected,
    showCounts,
  }: {
    label: (entry: T) => string;
    counts: Readonly<Record<string, number>>;
    selected: readonly string[];
    showCounts: boolean;
  },
): FilterOption[] {
  return entries
    .map((entry) => ({ entry, count: counts[entry.id] ?? 0 }))
    .filter(({ entry, count }) => count > 0 || selected.includes(entry.slug))
    .sort((a, b) => b.count - a.count)
    .map(({ entry, count }) => ({
      slug: entry.slug,
      label: label(entry),
      ...(showCounts ? { count } : {}),
    }));
}
