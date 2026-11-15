import type { Locale } from "../../config";
import { publicEnv } from "../../env";
import { routing } from "../../i18n/routing";

type PathKey = keyof typeof routing.pathnames;

/** Absolute, localised link to an app page (`/privacy` → `…/fr/confidentialite`). */
export function absoluteUrl(locale: Locale, path: PathKey): string {
  const entry = routing.pathnames[path];
  const localised = typeof entry === "string" ? entry : entry[locale];
  return new URL(`/${locale}${localised === "/" ? "" : localised}`, publicEnv.NEXT_PUBLIC_APP_URL)
    .href;
}
