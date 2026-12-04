import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Breadcrumbs, breadcrumbItem } from "@/components/breadcrumbs";
import { JsonLd } from "@/components/json-ld";
import { listCities, listEventTypes } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import type { Locale } from "@/lib/config";
import { Link, permanentRedirect, getPathname } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";
import { absoluteUrl } from "@/lib/seo/metadata";
import { buildItemList } from "@/lib/seo/structured-data";
import { getLanding, getLandingCopy } from "../landing";
import { calendarQuery } from "../lib/calendar-filters";
import { landingPath, type LandingKind } from "../lib/seo-canonical";
import { EventList } from "./event-list";

/** The desktop hero's tone for each kind of page (phones show no tile). */
const HERO_TONE: Record<LandingKind, string> = {
  city: "lg:bg-brand-sky",
  domain: "lg:bg-brand-peach",
  type: "lg:bg-brand-lime",
  month: "lg:bg-brand-lime",
};

const EXPLORE_CHIP =
  "inline-flex min-h-11 items-center rounded-full bg-muted px-4 text-small lg:min-h-9 lg:px-3.5 lg:font-semibold";

export async function LandingPage({
  kind,
  slug,
  locale,
  day,
}: {
  kind: LandingKind;
  slug: string;
  locale: Locale;
  day: string;
}) {
  const data = await getLanding(kind, slug, locale, day);
  if (!data) notFound();
  const path = landingPath(kind, data.slug);
  if (data.isRedirect) permanentRedirect({ href: path, locale });
  const t = await getTranslations("seo");
  const nav = await getTranslations("navigation");
  const tFilters = await getTranslations("calendar.filters");
  // Literal keys (the catalogue check reads them); a month page has no eyebrow.
  const eyebrows: Record<LandingKind, string | null> = {
    city: tFilters("city"),
    domain: tFilters("domain"),
    type: tFilters("type"),
    month: null,
  };
  const eyebrow = eyebrows[kind];
  const { title, intro } = await getLandingCopy(kind, data.name, locale);
  const [types, cities] = await Promise.all([listEventTypes(true), listCities(true)]);
  const names = {
    types: new Map(types.map((entry) => [entry.id, localizedName(entry, locale)])),
    cities: new Map(cities.map((entry) => [entry.id, localizedName(entry, locale)])),
  };
  const links = (
    [
      ["city", data.taxonomy.cities],
      ["domain", data.taxonomy.domains],
      ["type", data.taxonomy.types],
    ] as const
  ).flatMap(([entryKind, entries]) =>
    entries.map((entry) => ({
      href: landingPath(entryKind, entry.slug),
      label: localizedName(entry, locale),
    })),
  );
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs
        locale={locale}
        items={[
          breadcrumbItem(nav("home"), "/", locale),
          breadcrumbItem(nav("events"), "/events", locale),
          breadcrumbItem(title, path, locale),
        ]}
      />
      {/* Phones: title and intro in the page flow; desktops: one tinted hero tile. */}
      <header
        className={cn(
          "contents lg:flex lg:flex-col lg:gap-1 lg:rounded-[28px] lg:p-7.5",
          HERO_TONE[kind],
        )}
      >
        {eyebrow ? <p className="hidden text-small font-bold lg:block">{eyebrow}</p> : null}
        <h1 className="font-display text-h1 lg:text-hero">{title}</h1>
        <p className="text-body text-muted-foreground lg:text-[17px] lg:font-medium lg:text-foreground">
          {intro}
        </p>
      </header>
      <JsonLd
        data={buildItemList(
          data.page.items.map((event) => ({
            name: event.title,
            url: absoluteUrl(
              getPathname({
                locale,
                href: { pathname: "/events/[slug]", params: { slug: event.slug } },
              }),
            ),
          })),
        )}
      />
      {data.page.items.length ? (
        <EventList
          events={data.page.items}
          locale={locale}
          now={new Date()}
          names={names}
          source="calendar"
          label={title}
          desktopColumns={3}
        />
      ) : (
        <p>{(await getTranslations("calendar"))("empty.none")}</p>
      )}
      <Link
        href={{ pathname: "/events", query: calendarQuery(data.filters) }}
        className="inline-flex min-h-11 items-center font-semibold underline"
      >
        {nav("events")}
      </Link>
      <nav
        aria-labelledby="explore-heading"
        className="lg:flex lg:items-center lg:justify-between lg:gap-6 lg:rounded-xl lg:bg-card lg:px-5 lg:py-5"
      >
        <h2
          id="explore-heading"
          className="sr-only shrink-0 font-display text-h3 lg:not-sr-only lg:text-lg"
        >
          {t("explore")}
        </h2>
        <ul className="flex flex-wrap gap-2 lg:justify-end lg:gap-1.5">
          <li>
            <Link href="/events/this-month" className={EXPLORE_CHIP}>
              {t("monthTitle")}
            </Link>
          </li>
          {links.map((link) => (
            <li key={getPathname({ locale, href: link.href })}>
              <Link href={link.href} className={EXPLORE_CHIP}>
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
