import type { SeoPath } from "@/lib/seo/metadata";
import type { CalendarFilters } from "./calendar-filters";

export type LandingKind = "city" | "domain" | "type" | "month";
export function landingPath(kind: LandingKind, slug: string): SeoPath {
  switch (kind) {
    case "city":
      return { pathname: "/events/city/[slug]", params: { slug } };
    case "domain":
      return { pathname: "/events/domain/[slug]", params: { slug } };
    case "type":
      return { pathname: "/events/type/[slug]", params: { slug } };
    case "month":
      return "/events/this-month";
  }
}

export function resolveCalendarCanonical(filters: CalendarFilters): {
  path: SeoPath;
  noindex: boolean;
} {
  const fallback = { path: "/events" as const, noindex: true };
  if (
    filters.search !== null ||
    filters.past ||
    filters.forYou ||
    filters.sponsors ||
    filters.cursor
  )
    return fallback;
  const total = filters.cities.length + filters.domains.length + filters.types.length;
  if (total === 0 && filters.date.kind === "any") return { path: "/events", noindex: false };
  if (total === 0 && filters.date.kind === "preset" && filters.date.preset === "this-month")
    return { path: "/events/this-month", noindex: false };
  if (total !== 1 || filters.date.kind !== "any") return fallback;
  for (const [kind, values] of [
    ["city", filters.cities],
    ["domain", filters.domains],
    ["type", filters.types],
  ] as const) {
    const slug = values[0];
    if (slug) return { path: landingPath(kind, slug), noindex: false };
  }
  return fallback;
}
