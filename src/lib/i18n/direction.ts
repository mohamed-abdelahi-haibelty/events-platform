import { type Locale, RTL_LOCALES } from "../config";

export type Direction = "ltr" | "rtl";

/** Writing direction of a locale, for `<html dir>` and Base UI's direction provider. */
export function getDirection(locale: Locale): Direction {
  return RTL_LOCALES.includes(locale) ? "rtl" : "ltr";
}
