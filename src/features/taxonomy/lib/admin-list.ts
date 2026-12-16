type Entry = {
  slug: string;
  nameFr: string;
  nameAr: string;
  nameEn: string;
  eventCount: number;
};

/** Lower case without accents or Arabic vowel marks, so "educa" finds "Éducation". */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * The administrator's view of one list: entries whose slug or name in any language
 * contains `q`, in display order or most used first. The whole list is already loaded
 * (it is capped), so this runs on the page.
 */
export function selectTaxonomy<T extends Entry>(
  items: readonly T[],
  { q, sort }: { q?: string | undefined; sort?: "usage" | undefined },
): T[] {
  const query = fold(q?.trim() ?? "");
  const found = items.filter((entry) =>
    [entry.slug, entry.nameFr, entry.nameAr, entry.nameEn].some((text) =>
      fold(text).includes(query),
    ),
  );
  return sort === "usage" ? found.sort((a, b) => b.eventCount - a.eventCount) : found;
}
