import type { Locale } from "@/lib/config";

export type TaxonomyNames = Readonly<Record<Locale, string>>;

const FALLBACK_ORDER: readonly Locale[] = ["fr", "en", "ar"];

/**
 * The entry's name in `locale`, else the first non-blank name in French, English,
 * Arabic order. Never empty: the slug is the last resort.
 */
export function localizedName(
  entry: { slug: string; names: TaxonomyNames },
  locale: Locale,
): string {
  for (const candidate of [locale, ...FALLBACK_ORDER]) {
    const name = entry.names[candidate].trim();
    if (name) return name;
  }
  return entry.slug;
}
