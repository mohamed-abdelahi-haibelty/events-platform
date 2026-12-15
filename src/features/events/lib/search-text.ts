/** Longest search kept from a URL, and the shortest worth running. */
export const SEARCH_TEXT_MAX = 60;
const MIN_LENGTH = 2;

/**
 * Letters treated as the same when searching: French accents, and the Arabic variants
 * people type interchangeably. The database folds its text with the same two strings
 * (Postgres `translate`), so both sides always agree. Same length, character by character.
 */
export const FOLD_FROM = "àâäáãéèêëíîïìóôöòõúùûüçñÿأإآٱةىؤئ";
export const FOLD_TO = "aaaaaeeeeiiiiooooouuuucnyااااهيوي";

const FOLD = new Map(
  [...FOLD_FROM].map((letter, index) => [letter, [...FOLD_TO][index] ?? letter]),
);

/** The search typed by the reader, as shown back to them; null when there is nothing to search. */
export function parseSearchText(value: string | null): string | null {
  const text = (value ?? "").trim().replace(/\s+/g, " ").slice(0, SEARCH_TEXT_MAX).trim();
  return text.length >= MIN_LENGTH ? text : null;
}

export function foldSearchText(text: string): string {
  return [...text.normalize("NFC").toLowerCase()]
    .map((letter) => FOLD.get(letter) ?? letter)
    .join("");
}

/** One LIKE pattern per word of the search; an event matches when every word does. */
export function searchPatterns(text: string): string[] {
  return foldSearchText(text)
    .split(" ")
    .filter(Boolean)
    .map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`);
}
