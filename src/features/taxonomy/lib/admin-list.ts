type Entry = {
  slug: string;
  nameFr: string;
  nameAr: string;
  nameEn: string;
  eventCount: number;
};

/** Lower case without accents or Arabic vowel marks, so "educa" finds "Éducation". */
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const ARABIC = /\p{Script=Arabic}/u;

/**
 * Whether a name was left in another language: the three names are required, so a missing
 * translation shows as an Arabic name without Arabic letters, or the reverse.
 */
export const needsTranslation = (entry: Pick<Entry, "nameFr" | "nameAr" | "nameEn">) =>
  !ARABIC.test(entry.nameAr) || ARABIC.test(entry.nameFr) || ARABIC.test(entry.nameEn);

/**
 * The administrator's view of one list: entries whose slug or name in any language
 * contains `q` (or only those to translate), in display order or most used first. The whole list is already loaded
 * (it is capped), so this runs on the page.
 */
export function selectTaxonomy<T extends Entry>(
  items: readonly T[],
  {
    q,
    sort,
    untranslated = false,
  }: { q?: string | undefined; sort?: "usage" | undefined; untranslated?: boolean },
): T[] {
  const query = fold(q?.trim() ?? "");
  const found = items.filter(
    (entry) =>
      (!untranslated || needsTranslation(entry)) &&
      [entry.slug, entry.nameFr, entry.nameAr, entry.nameEn].some((text) =>
        fold(text).includes(query),
      ),
  );
  return sort === "usage" ? found.sort((a, b) => b.eventCount - a.eventCount) : found;
}
