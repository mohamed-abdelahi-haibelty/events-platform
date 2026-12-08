import type { Locale } from "@/lib/config";

/** Who an event is for, offered as chips in the event's own language. */
export const AUDIENCE_SUGGESTIONS: Record<Locale, readonly string[]> = {
  fr: [
    "Étudiants",
    "Jeunes diplômés",
    "Professionnels",
    "Entrepreneurs",
    "Familles",
    "Tout public",
  ],
  ar: ["الطلاب", "حديثو التخرج", "المهنيون", "رواد الأعمال", "العائلات", "الجمهور العام"],
  en: [
    "Students",
    "Recent graduates",
    "Professionals",
    "Entrepreneurs",
    "Families",
    "General public",
  ],
};

const SEPARATOR = /\s*[,،]\s*/;
const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;
const parts = (text: string) =>
  text
    .split(SEPARATOR)
    .map((part) => part.trim())
    .filter(Boolean);

/** Whether the audience text already names this audience. */
export function hasAudience(text: string, audience: string) {
  return parts(text).some((part) => same(part, audience));
}

/** The audience text with this audience added, or removed when it was there. */
export function toggleAudience(text: string, audience: string, locale: Locale) {
  const list = parts(text);
  const next = hasAudience(text, audience)
    ? list.filter((part) => !same(part, audience))
    : [...list, audience];
  return next.join(locale === "ar" ? "، " : ", ");
}
