import { createFormatter } from "next-intl";

import { DEFAULT_TIME_ZONE, type Locale } from "../config";
import { formats } from "./formats";

/** The `Intl` locale for an app locale: Western digits (0–9) everywhere, Arabic included. */
export function toIntlLocale(locale: Locale): string {
  return `${locale}-u-nu-latn`;
}

type AppFormatterOptions = {
  locale: Locale;
  /** IANA zone of the event being shown; dates are stored in UTC. */
  timeZone?: string;
};

/**
 * next-intl's formatter with the app's named formats, pinned to Western digits and to
 * the event's time zone. Works in Server and Client Components alike.
 *
 * ```ts
 * const format = getAppFormatter({ locale, timeZone: event.timeZone });
 * format.dateTime(event.startsAt, "eventDate"); // "samedi 14 novembre 2026"
 * format.relativeTime(event.startsAt, now);     // "dans 2 jours"
 * format.number(registeredCount);               // "1 250"
 * ```
 *
 * Relative time always takes an explicit `now`, so cached pages never depend on the
 * render time. Plurals are ICU messages in the catalogues (`{count, plural, …}`).
 */
export function getAppFormatter({ locale, timeZone = DEFAULT_TIME_ZONE }: AppFormatterOptions) {
  return createFormatter({
    // next-intl types `locale` as an app locale; the value only reaches `Intl`, which
    // accepts the Unicode extension.
    locale: toIntlLocale(locale) as Locale,
    timeZone,
    formats,
  });
}
