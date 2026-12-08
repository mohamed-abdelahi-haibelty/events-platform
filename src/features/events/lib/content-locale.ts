import type { Locale } from "@/lib/config";

const ARABIC_SCRIPT = /[؀-ۿݐ-ݿࢠ-ࣿ]/;

/**
 * The language a new event is written in, guessed from its title so the first screen
 * does not ask: Arabic script means Arabic; otherwise the interface language, and
 * French for a Latin title typed on the Arabic interface. It can be changed later.
 */
export function guessContentLocale(title: string, interfaceLocale: Locale): Locale {
  if (ARABIC_SCRIPT.test(title)) return "ar";
  if (interfaceLocale !== "ar") return interfaceLocale;
  return title.trim() ? "fr" : "ar";
}
