import { SparklesIcon, SlidersHorizontalIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";

import { EmptyState } from "@/components/empty-state";
import { SectionHeading } from "@/components/section-heading";
import { Card } from "@/components/ui/card";
import { listCities, listDomains, listEventTypes } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import type { Locale } from "@/lib/config";
import { LinkPending } from "@/components/link-pending";
import { Link, type Href } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { ListQuery } from "../lib/calendar-filters";
import { lcpCoverIndex } from "../lib/lcp-cover";
import { countUpcomingEvents, listPublishedEvents } from "../queries";
import { CardClickTracker } from "./card-click-tracker";
import { EventListCard, toneAt } from "./event-list-card";

/** How many upcoming events the home page shows before "See all". */
const HOME_EVENT_COUNT = 5;
const UPCOMING: ListQuery = {
  domainIds: [],
  typeIds: [],
  cityIds: [],
  from: null,
  to: null,
  sponsors: false,
  past: false,
};

const CHIP =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-small font-semibold whitespace-nowrap hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

function ChipRow({
  label,
  chips,
}: {
  label: string;
  chips: { key: string; href: Href; label: string }[];
}) {
  return (
    <nav aria-label={label}>
      <ul className="-mx-3 scrollbar-none flex gap-2 overflow-x-auto px-3 py-1 lg:mx-0 lg:flex-wrap lg:px-0">
        {chips.map((chip) => (
          <li key={chip.key} className="shrink-0">
            <Link href={chip.href} className={CHIP}>
              {chip.label}
              <LinkPending />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The data part of the home page: the count, shortcuts, upcoming events and entry
 * points by city and domain. Rendered per request from cached reads, so the build
 * needs no database and a visit does not query it while the cache holds.
 */
export async function HomeEvents() {
  const locale: Locale = await getLocale();
  // Request time: registration hints depend on the current instant.
  await connection();
  const now = new Date();
  const t = await getTranslations("home");
  const [total, page, domains, types, cities] = await Promise.all([
    countUpcomingEvents(),
    listPublishedEvents(UPCOMING, null, locale),
    listDomains(),
    listEventTypes(true),
    listCities(true),
  ]);
  const events = page.items.slice(0, HOME_EVENT_COUNT);
  const coverIndex = lcpCoverIndex(events);
  const names = {
    types: new Map(types.map((entry) => [entry.id, localizedName(entry, locale)])),
    cities: new Map(cities.map((entry) => [entry.id, localizedName(entry, locale)])),
  };

  return (
    <>
      <Card tone="primary" span="full" className="gap-2 p-5 lg:min-h-44 lg:justify-end lg:p-8">
        <h1 className="max-w-xl font-display text-display lg:text-5xl lg:leading-tight">
          {t("title", { count: total })}
        </h1>
      </Card>
      <nav aria-label={t("shortcuts")} className="col-span-full">
        <ul className="-mx-3 scrollbar-none flex gap-2 overflow-x-auto px-3 py-1 lg:mx-0 lg:flex-wrap lg:px-0">
          <li className="shrink-0">
            <Link
              href={{ pathname: "/events", query: { view: "for-you" } }}
              className={cn(CHIP, "bg-primary text-primary-foreground hover:bg-primary")}
            >
              <SparklesIcon aria-hidden className="size-3.75" />
              {t("forYou")}
              <LinkPending />
            </Link>
          </li>
          <li className="shrink-0">
            <Link href={{ pathname: "/events", query: { date: "this-week" } }} className={CHIP}>
              {t("thisWeek")}
              <LinkPending />
            </Link>
          </li>
          <li className="shrink-0">
            <Link href={{ pathname: "/events", query: { sponsors: "1" } }} className={CHIP}>
              {t("sponsors")}
              <LinkPending />
            </Link>
          </li>
          <li className="shrink-0">
            <Link href="/events" className={CHIP}>
              <SlidersHorizontalIcon aria-hidden className="size-3.75" />
              {t("allFilters")}
              <LinkPending />
            </Link>
          </li>
        </ul>
      </nav>
      <section className="col-span-full flex flex-col gap-2.5">
        <SectionHeading title={t("upcoming")} link={{ href: "/events", label: t("seeAll") }} />
        {events.length === 0 ? (
          <EmptyState message={t("empty")} />
        ) : (
          <CardClickTracker source="home">
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
              {events.map((event, index) => (
                <li
                  key={event.id}
                  data-card-position={index}
                  className={index === 0 ? "sm:col-span-2" : undefined}
                >
                  <EventListCard
                    event={event}
                    locale={locale}
                    now={now}
                    names={names}
                    tone={index === 0 ? "default" : toneAt(index - 1)}
                    priority={index === coverIndex}
                  />
                </li>
              ))}
            </ul>
          </CardClickTracker>
        )}
      </section>
      <section className="col-span-full flex flex-col gap-2">
        <h2 className="font-display text-h2">{t("byCity")}</h2>
        <ChipRow
          label={t("byCity")}
          chips={cities.map((entry) => ({
            key: entry.id,
            href: { pathname: "/events", query: { city: entry.slug } },
            label: localizedName(entry, locale),
          }))}
        />
      </section>
      <section className="col-span-full flex flex-col gap-2">
        <h2 className="font-display text-h2">{t("byDomain")}</h2>
        <ChipRow
          label={t("byDomain")}
          chips={domains.map((entry) => ({
            key: entry.id,
            href: { pathname: "/events", query: { domain: entry.slug } },
            label: localizedName(entry, locale),
          }))}
        />
      </section>
    </>
  );
}
