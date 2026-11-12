import { defineRouting } from "next-intl/routing";

import { DEFAULT_LOCALE, LOCALES } from "../config";

/** The language choice is remembered for a year; it is a preference, not tracking. */
export const LOCALE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/**
 * The single source of truth for locales and localised URLs.
 *
 * Every URL carries its locale (`/fr`, `/ar`, `/en`). Keys of `pathnames` are the
 * internal route paths under `src/app/[locale]/`; values are what each locale shows
 * in the address bar. Add a route here when its page is added.
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
  localeCookie: { maxAge: LOCALE_COOKIE_MAX_AGE_SECONDS },
  // hreflang alternates belong to the SEO foundation; no Link header until then.
  alternateLinks: false,
  pathnames: {
    "/": "/",
    "/events": { fr: "/evenements", ar: "/events", en: "/events" },
    "/dev/ui": "/dev/ui",
  },
});
