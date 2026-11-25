import type { Locale } from "@/lib/config";
import { arabic } from "@/lib/fonts/arabic";
import { cn } from "@/lib/utils";
import { getDirection } from "./direction";

/**
 * Props for content written in `locale` that can differ from the page's language (an
 * event title in a list): its `lang` and `dir`, so it keeps its punctuation in place;
 * `content-text`, so it keeps the page's alignment; and, for Arabic, the Arabic font
 * variable, so a French page loads Thmanyah only when it shows Arabic text. Without a
 * language (a card saved on the device by an older version) only the classes apply.
 */
export function contentProps(locale: Locale | undefined, className?: string) {
  return {
    ...(locale ? { lang: locale, dir: getDirection(locale) } : {}),
    className: cn("content-text", locale === "ar" && arabic.variable, className),
  };
}
