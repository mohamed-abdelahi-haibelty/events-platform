import { CalendarIcon, MicIcon, SparklesIcon, SlidersHorizontalIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";

import { EmptyState } from "@/components/empty-state";
import { Logo } from "@/components/logo";
import { InstallLink } from "@/components/pwa/install-link";
import { buttonVariants } from "@/components/ui/button-variants";
import { SectionHeading } from "@/components/section-heading";
import { Card } from "@/components/ui/card";
import { listCities, listDomains, listEventTypes } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import type { Locale } from "@/lib/config";
import { LinkPending } from "@/components/link-pending";
import { getPathname, Link, type Href } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { ListQuery } from "../lib/calendar-filters";
import { filterOptions } from "../lib/filter-options";
import { lcpCoverIndex } from "../lib/lcp-cover";
import { countEventsByTaxonomy, countUpcomingEvents, listPublishedEvents } from "../queries";
import { CardClickTracker } from "./card-click-tracker";
import { EventListCard } from "./event-list-card";
import { SearchField } from "./search-field";

/** How many upcoming events the home page shows before "See all". */
const HOME_EVENT_COUNT = 5;
/** The hero offers the cities with the most events; all of them are listed below. */
const HERO_CITY_COUNT = 3;
const UPCOMING: ListQuery = {
  search: null,
  domainIds: [],
  typeIds: [],
  cityIds: [],
  excludedCityIds: [],
  from: null,
  to: null,
  sponsors: false,
  past: false,
};

const CHIP =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 text-small font-semibold whitespace-nowrap hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const HERO_CHIP =
  "inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary-foreground/12 px-4 text-small font-semibold whitespace-nowrap text-primary-foreground hover:bg-primary-foreground/20 focus-visible:ring-2 focus-visible:ring-primary-foreground focus-visible:outline-none";

function ChipRow({
  label,
  chips,
}: {
  label: string;
  chips: { key: string; href: Href; label: string; count?: number | undefined }[];
}) {
  return (
    <nav aria-label={label}>
      <ul className="-mx-3 scrollbar-none flex gap-2 overflow-x-auto px-3 py-1 lg:mx-0 lg:flex-wrap lg:px-0">
        {chips.map((chip) => (
          <li key={chip.key} className="shrink-0">
            <Link href={chip.href} className={CHIP}>
              {chip.label}
              {chip.count === undefined ? null : (
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {chip.count}
                </span>
              )}
              <LinkPending />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The desktop grid's green invitation to organizers (phones get the page's own tile). */
function OrganizerTile({ labels }: { labels: { title: string; body: string; action: string } }) {
  return (
    <Card tone="green" className="w-full justify-between gap-4 p-6">
      <MicIcon aria-hidden className="size-6 text-brand-lime" />
      <div className="flex flex-col gap-1.5">
        <h3 className="font-display text-tile">{labels.title}</h3>
        <p className="text-sm leading-tight font-medium">{labels.body}</p>
      </div>
      <Link
        href="/become-organizer"
        className={cn(
          buttonVariants({ size: "md" }),
          "h-11 self-start bg-brand-lime px-4 text-foreground",
        )}
      >
        {labels.action}
        <LinkPending />
      </Link>
    </Card>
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
  const tSearch = await getTranslations("calendar.search");
  const [total, page, domains, types, cities, counts] = await Promise.all([
    countUpcomingEvents(),
    listPublishedEvents(UPCOMING, null, locale),
    listDomains(),
    listEventTypes(true),
    listCities(true),
    countEventsByTaxonomy(false),
  ]);
  const events = page.items.slice(0, HOME_EVENT_COUNT);
  const coverIndex = lcpCoverIndex(events);
  const organizerLabels = {
    title: t("organizersTitle"),
    body: t("organizersBody"),
    action: t("becomeOrganizer"),
  };
  const names = {
    types: new Map(types.map((entry) => [entry.id, localizedName(entry, locale)])),
    cities: new Map(cities.map((entry) => [entry.id, localizedName(entry, locale)])),
  };

  // Only what leads somewhere, the fullest first.
  const withEvents = (entries: typeof domains) =>
    filterOptions(entries, {
      label: (entry) => localizedName(entry, locale),
      counts,
      selected: [],
      showCounts: true,
    });
  const cityOptions = withEvents(cities);
  const domainOptions = withEvents(domains);
  const quickLinks: { key: string; href: Href; label: string; date: boolean }[] = [
    ...(
      [
        ["today", t("today")],
        ["this-week", t("thisWeek")],
        ["this-month", t("thisMonth")],
      ] as const
    ).map(([date, label]) => ({
      key: date,
      href: { pathname: "/events" as const, query: { date } },
      label,
      date: true,
    })),
    ...cityOptions.slice(0, HERO_CITY_COUNT).map((city) => ({
      key: city.slug,
      href: { pathname: "/events" as const, query: { city: city.slug } },
      label: city.label,
      date: false,
    })),
  ];

  return (
    <>
      <Card
        tone="primary"
        span="full"
        className="gap-4 p-5 lg:col-span-4 lg:justify-between lg:gap-6 lg:p-8"
      >
        <h1 className="font-display text-display text-balance lg:max-w-150 lg:text-hero">
          {t("title", { count: total })}
        </h1>
        <div className="flex min-w-0 flex-col gap-3">
          <form method="get" action={getPathname({ locale, href: "/events" })} className="flex">
            <SearchField
              id="home-search"
              label={tSearch("label")}
              placeholder={tSearch("placeholder")}
              submitLabel={tSearch("action")}
              className="lg:h-13"
            />
          </form>
          <nav aria-label={t("quickSearch")}>
            <ul className="-mx-5 scrollbar-none flex gap-2 overflow-x-auto px-5 py-1 lg:mx-0 lg:flex-wrap lg:px-0">
              {quickLinks.map((link) => (
                <li key={link.key} className="shrink-0">
                  <Link href={link.href} className={HERO_CHIP}>
                    {link.date ? <CalendarIcon aria-hidden className="size-3.75" /> : null}
                    {link.label}
                    <LinkPending />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </Card>
      {/* Desktop only: phones reach the install guide from the information menu. */}
      <Card tone="lime" className="hidden justify-between gap-0 p-6 lg:col-span-2 lg:flex">
        <Logo decorative size={88} motion="bob" />
        <div className="flex flex-col items-start gap-1.5">
          <h2 className="font-display text-tile">{t("installTitle")}</h2>
          <p className="text-sm leading-tight font-medium">{t("installBody")}</p>
          <InstallLink className={cn(buttonVariants({ size: "md" }), "mt-1.5 h-11 px-4")}>
            {t("installAction")}
          </InstallLink>
        </div>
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
            <Link href="/events" className={CHIP}>
              <SlidersHorizontalIcon aria-hidden className="size-3.75" />
              {t("allFilters")}
              <LinkPending />
            </Link>
          </li>
          <li className="shrink-0">
            <Link href={{ pathname: "/events", query: { sponsors: "1" } }} className={CHIP}>
              {t("sponsors")}
              <LinkPending />
            </Link>
          </li>
        </ul>
      </nav>
      <section className="col-span-full flex flex-col gap-2.5">
        <SectionHeading
          title={t("upcoming")}
          {...(events.length ? { link: { href: "/events", label: t("seeAll") } } : {})}
        />
        {events.length === 0 ? (
          <>
            <EmptyState
              message={t("empty")}
              action={
                <Link
                  href={{ pathname: "/events", query: { past: "1" } }}
                  className={buttonVariants({ variant: "secondary" })}
                >
                  {t("showPast")}
                  <LinkPending />
                </Link>
              }
            />
            <div className="hidden lg:grid lg:grid-cols-6">
              <div className="flex lg:col-span-2">
                <OrganizerTile labels={organizerLabels} />
              </div>
            </div>
          </>
        ) : (
          <CardClickTracker source="home">
            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6 lg:gap-4">
              {events.map((event, index) => (
                <li
                  key={event.id}
                  data-card-position={index}
                  className={
                    index === 0 ? "sm:col-span-2 lg:col-span-4 lg:row-span-2" : "lg:col-span-2"
                  }
                >
                  <EventListCard
                    event={event}
                    locale={locale}
                    now={now}
                    names={names}
                    priority={index === coverIndex}
                    desktopLayout={index === 0 ? "featured" : index < 3 ? "side" : "bottom"}
                  />
                </li>
              ))}
              {/* Desktop: the organizer invitation closes the grid (phones see it below). */}
              <li className="hidden lg:col-span-2 lg:flex">
                <OrganizerTile labels={organizerLabels} />
              </li>
            </ul>
          </CardClickTracker>
        )}
      </section>
      {(
        [
          ["city", t("byCity"), cityOptions],
          ["domain", t("byDomain"), domainOptions],
        ] as const
      ).map(([filter, title, options]) =>
        options.length ? (
          <section key={filter} className="col-span-full flex flex-col gap-2 lg:col-span-3">
            <h2 className="font-display text-h2">{title}</h2>
            <ChipRow
              label={title}
              chips={options.map((option) => ({
                key: option.slug,
                href: { pathname: "/events", query: { [filter]: option.slug } },
                label: option.label,
                count: option.count,
              }))}
            />
          </section>
        ) : null,
      )}
    </>
  );
}
