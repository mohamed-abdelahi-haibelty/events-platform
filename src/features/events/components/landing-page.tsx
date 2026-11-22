import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Breadcrumbs, breadcrumbItem } from "@/components/breadcrumbs";
import { JsonLd } from "@/components/json-ld";
import { PageHeader } from "@/components/page-header";
import { listCities, listEventTypes } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import type { Locale } from "@/lib/config";
import { Link, permanentRedirect, getPathname } from "@/lib/i18n/navigation";
import { absoluteUrl } from "@/lib/seo/metadata";
import { buildItemList } from "@/lib/seo/structured-data";
import { getLanding, getLandingCopy } from "../landing";
import { calendarQuery } from "../lib/calendar-filters";
import { landingPath, type LandingKind } from "../lib/seo-canonical";
import { EventList } from "./event-list";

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
      <PageHeader title={title} />
      <p className="text-body text-muted-foreground">{intro}</p>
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
      <nav aria-label={t("explore")}>
        <ul className="flex flex-wrap gap-2">
          <li>
            <Link
              href="/events/this-month"
              className="inline-flex min-h-11 items-center rounded-full bg-muted px-4 text-small"
            >
              {t("monthTitle")}
            </Link>
          </li>
          {links.map((link) => (
            <li key={getPathname({ locale, href: link.href })}>
              <Link
                href={link.href}
                className="inline-flex min-h-11 items-center rounded-full bg-muted px-4 text-small"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
