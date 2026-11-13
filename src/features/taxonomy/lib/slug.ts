/** Longest slug kept in URLs, numeric suffix included. */
export const SLUG_MAX_LENGTH = 60;

/**
 * Simple, readable transliteration of the Arabic letters (after NFKD, so hamza and
 * madda carriers arrive as their base letter plus a removed combining mark).
 */
const ARABIC_LETTERS: Readonly<Record<string, string>> = {
  ا: "a",
  ب: "b",
  ت: "t",
  ث: "th",
  ج: "j",
  ح: "h",
  خ: "kh",
  د: "d",
  ذ: "dh",
  ر: "r",
  ز: "z",
  س: "s",
  ش: "sh",
  ص: "s",
  ض: "d",
  ط: "t",
  ظ: "z",
  ع: "a",
  غ: "gh",
  ف: "f",
  ق: "q",
  ك: "k",
  ل: "l",
  م: "m",
  ن: "n",
  ه: "h",
  و: "w",
  ي: "y",
  ى: "a",
  ة: "a",
  ء: "",
  ـ: "",
};

/** Latin letters that Unicode does not decompose into a base letter plus accents. */
const LATIN_LIGATURES: Readonly<Record<string, string>> = { œ: "oe", æ: "ae", ß: "ss" };

function transliterate(character: string): string {
  const code = character.charCodeAt(0);
  // Arabic-Indic (U+0660–U+0669) and Eastern Arabic-Indic (U+06F0–U+06F9) digits.
  if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
  if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
  return ARABIC_LETTERS[character] ?? LATIN_LIGATURES[character] ?? character;
}

function trimHyphens(value: string): string {
  return value.replace(/^-+|-+$/g, "");
}

/** Lower-case ASCII words joined by hyphens, or "" when nothing usable remains. */
export function slugify(input: string): string {
  const ascii = Array.from(input.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, ""))
    .map(transliterate)
    .join("");
  const slug = trimHyphens(ascii.replace(/[^a-z0-9]+/g, "-"));
  return trimHyphens(slug.slice(0, SLUG_MAX_LENGTH));
}

/**
 * A slug for `name` that is not in `taken`: the plain slug, else the first free
 * `-2`, `-3`, … suffix. Null when the name has no letter or digit to build one from.
 */
export function generateSlug(name: string, taken: ReadonlySet<string>): string | null {
  const base = slugify(name);
  if (!base) return null;
  if (!taken.has(base)) return base;
  for (let suffix = 2; ; suffix += 1) {
    const ending = `-${suffix}`;
    const candidate = `${trimHyphens(base.slice(0, SLUG_MAX_LENGTH - ending.length))}${ending}`;
    if (!taken.has(candidate)) return candidate;
  }
}
