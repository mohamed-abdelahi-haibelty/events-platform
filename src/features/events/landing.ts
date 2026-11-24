import "server-only";
import { notFound } from "next/navigation";
import { cacheLife, cacheTag } from "next/cache";
import { getTranslations } from "next-intl/server";
import { eventsListTag, taxonomyTag } from "@/lib/cache/tags";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getBySlug, listCities, listDomains, listEventTypes } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { buildMetadata } from "@/lib/seo/metadata";
import { emptyCalendarFilters, toListQuery } from "./lib/calendar-filters";
import { landingPath, type LandingKind } from "./lib/seo-canonical";
import { listPublishedEvents } from "./queries";

/** Cached public lists only; day is part of the key so month boundaries expire naturally. */
export async function getLanding(kind: LandingKind, slug: string, locale: Locale, day: string) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(eventsListTag(), taxonomyTag());
  const [domains, types, cities, lookup] = await Promise.all([
    listDomains(),
    listEventTypes(),
    listCities(),
    kind === "month" ? null : getBySlug(kind === "type" ? "event_type" : kind, slug),
  ]);
  if (kind !== "month" && !lookup) return null;
  const canonicalSlug = lookup?.entry.slug ?? "";
  const filters = emptyCalendarFilters();
  if (kind === "month") filters.date = { kind: "preset", preset: "this-month" };
  else
    filters[kind === "city" ? "cities" : kind === "domain" ? "domains" : "types"] = [canonicalSlug];
  const taxonomy = { domains, types, cities };
  // A retired entry's own landing URL still works and lists its existing events.
  const filterTaxonomy =
    lookup && !lookup.entry.isActive
      ? {
          domains: kind === "domain" ? [...domains, lookup.entry] : domains,
          types: kind === "type" ? [...types, lookup.entry] : types,
          cities: kind === "city" ? [...cities, lookup.entry] : cities,
        }
      : taxonomy;
  const now = new Date(`${day}T12:00:00Z`);
  const page = await listPublishedEvents(
    toListQuery(filters, filterTaxonomy, { now, timeZone: DEFAULT_TIME_ZONE }),
    null,
    locale,
  );
  return {
    page,
    taxonomy,
    name: lookup ? localizedName(lookup.entry, locale) : "",
    slug: canonicalSlug,
    isRedirect: lookup?.isRedirect ?? false,
    filters,
  };
}

export async function landingMetadata(
  kind: LandingKind,
  slug: string,
  locale: Locale,
  day: string,
) {
  const lookup =
    kind === "month" ? null : await getBySlug(kind === "type" ? "event_type" : kind, slug);
  if (lookup?.isRedirect) {
    const { permanentRedirect } = await import("@/lib/i18n/navigation");
    permanentRedirect({ href: landingPath(kind, lookup.entry.slug), locale });
  }
  const data = await getLanding(kind, slug, locale, day);
  if (!data) notFound();
  const copy = await getLandingCopy(kind, data.name, locale);
  return buildMetadata({
    title: copy.title,
    description: copy.intro,
    path: landingPath(kind, data.slug),
    locale,
    noindex: data.page.items.length === 0,
  });
}

export async function getLandingCopy(kind: LandingKind, name: string, locale: Locale) {
  const t = await getTranslations({ locale, namespace: "seo" });
  switch (kind) {
    case "city":
      return { title: t("cityTitle", { name }), intro: t("cityIntro", { name }) };
    case "domain":
      return { title: t("domainTitle", { name }), intro: t("domainIntro", { name }) };
    case "type":
      return { title: t("typeTitle", { name }), intro: t("typeIntro", { name }) };
    case "month":
      return { title: t("monthTitle"), intro: t("monthIntro") };
  }
}
