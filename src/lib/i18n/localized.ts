import { DEFAULT_LOCALE, type Locale } from "../config";

/** Order tried after the requested locale, for database content with translations. */
export const LOCALIZED_FALLBACK_ORDER: readonly Locale[] = [DEFAULT_LOCALE, "en", "ar"];

type Text = string | null | undefined;

/** Per-locale values, as stored in a jsonb column (`{ "fr": "…", "ar": "…" }`). */
export type LocalizedValues = Partial<Record<Locale, Text>>;

/** A record with one column per locale: `name_fr`, `name_ar`, `name_en`. */
export type LocalizedColumns<Field extends string> = Partial<Record<`${Field}_${Locale}`, Text>>;

/** Thrown when no locale has a non-blank value; database constraints should prevent it. */
export class MissingTranslationError extends Error {
  override name = "MissingTranslationError";
}

/**
 * Reads translated database content in `locale`, falling back fr → en → ar, and never
 * returns an empty string. Blank values count as missing.
 *
 * - `getLocalized(event.label, locale)` for per-locale JSON;
 * - `getLocalized(city, locale, "name")` for `name_fr` / `name_ar` / `name_en` columns.
 */
export function getLocalized(values: LocalizedValues, locale: Locale): string;
export function getLocalized<Field extends string>(
  record: LocalizedColumns<Field>,
  locale: Locale,
  field: Field,
): string;
export function getLocalized(
  source: Partial<Record<string, Text>>,
  locale: Locale,
  field?: string,
): string {
  for (const candidate of [locale, ...LOCALIZED_FALLBACK_ORDER]) {
    const value = source[field === undefined ? candidate : `${field}_${candidate}`];
    if (value != null && value.trim() !== "") return value;
  }
  throw new MissingTranslationError(
    `No translation in any locale${field === undefined ? "" : ` for "${field}"`}.`,
  );
}
