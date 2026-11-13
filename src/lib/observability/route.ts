import { LOCALES, type Locale } from "../config";
import { routing } from "../i18n/routing";

export type TelemetryRoute = keyof typeof routing.pathnames | "/api/health" | "unknown";

export function isTelemetryRoute(value: unknown): value is TelemetryRoute {
  return (
    typeof value === "string" &&
    (value === "unknown" || value === "/api/health" || Object.hasOwn(routing.pathnames, value))
  );
}

/** Return a known route template, never an identifier, query, hash or card token. */
export function routeContext(path: string): { route: TelemetryRoute; locale?: Locale } {
  if (!path.trim()) return { route: "unknown" };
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
  return {
    route: isTelemetryRoute(route) ? route : ("unknown" as const),
    ...(locale ? { locale } : {}),
  };
}
