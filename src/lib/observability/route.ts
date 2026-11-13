import { LOCALES } from "../config";
import { routing } from "../i18n/routing";

/** Return a known route template, never an identifier, query, hash or card token. */
export function routeContext(path: string) {
  let pathname: string;
  try {
    pathname = new URL(path, "https://routing.invalid").pathname.replace(/\/$/, "") || "/";
  } catch {
    return { route: "unknown" };
  }
  const first = pathname.split("/")[1];
  const locale = LOCALES.find((value) => value === first);
  const unprefixed = locale ? pathname.slice(locale.length + 1) || "/" : pathname;
  const route =
    Object.entries(routing.pathnames).find(
      ([internal, translated]) =>
        internal === unprefixed ||
        (typeof translated === "string"
          ? translated === unprefixed
          : Object.values(translated).some((value) => value === unprefixed)),
    )?.[0] ?? (unprefixed === "/api/health" ? "/api/health" : "unknown");
  return { route, ...(locale ? { locale } : {}) };
}
