import { JsonLd } from "@/components/json-ld";
import { absoluteUrl } from "@/lib/seo/metadata";
import { buildBreadcrumbs, buildItemList } from "@/lib/seo/structured-data";
import { SparklesIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";

import { EmptyState } from "@/components/empty-state";
import { LinkPending } from "@/components/link-pending";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button-variants";
import { getOwnProfile, listOwnInterests } from "@/features/profile/queries";
import { listCities, listDomains, listEventTypes } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { getSession } from "@/lib/authz";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import {
  activeFilterNames,
  calendarQuery,
  emptyCalendarFilters,
  isNarrowed,
  parseCalendarSearchParams,
  toListQuery,
  withFilters,
  withoutAnyFilter,
  type CalendarFilters,
  type ListQuery,
} from "../lib/calendar-filters";
import { CALENDAR_RESULTS_ID, FILTERS_FORM_ID } from "../lib/calendar-form";
import { filterOptions } from "../lib/filter-options";
import {
  countEventsByTaxonomy,
  countPublishedEvents,
  listPublishedEvents,
  listPublishedEventsThrough,
  type EventListItem,
} from "../queries";
import { ActiveFilterChips } from "./active-filter-chips";
import { EventList, NEXT_EVENTS_ANCHOR } from "./event-list";
import { FilterFields, type FilterFieldsLabels } from "./filter-fields";
import { FilterSheet } from "./filter-sheet";
import { SearchField } from "./search-field";
import { SuggestedEvents } from "./suggested-events";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

type Reader =
  { status: "signed_out" } | { status: "ready"; domainIds: string[]; cityId: string | null };

/** How many other events an empty result offers. */
const SUGGESTION_COUNT = 3;

/** Request-time and private: never call from a cached function. */
async function readReader(): Promise<Reader> {
  const session = await getSession();
  if (!session.ok) return { status: "signed_out" };
  const [domainIds, profile] = await Promise.all([listOwnInterests(), getOwnProfile()]);
  return { status: "ready", domainIds, cityId: profile?.cityId ?? null };
}

const TAB =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-small font-semibold whitespace-nowrap focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground";

const calendarHref = (filters: CalendarFilters) => ({
  pathname: "/events" as const,
  query: calendarQuery(filters),
});

/** The page title for a view: its H1 and the browser's title. */
export async function getCalendarTitle(filters: Pick<CalendarFilters, "forYou" | "past">) {
  const t = await getTranslations("calendar");
  if (filters.forYou) return t("forYouTitle");
  return filters.past ? t("pastTitle") : t("upcoming");
}

/**
 * The calendar page: everything here depends on the URL query or the reader. It runs
 * at request time; its data comes from the cached taxonomy, count and event-list
 * reads, and for-you adds the reader's own interests and city.
 */
export async function Calendar({ searchParams }: Props) {
  const filters = parseCalendarSearchParams(await searchParams);
  const locale: Locale = await getLocale();
  // Request time: date presets and registration hints depend on the current instant.
  await connection();
  const now = new Date();
  const t = await getTranslations("calendar");
  const tFilters = await getTranslations("calendar.filters");
  const [domains, types, cities, reader, typeNames, cityNames, counts] = await Promise.all([
    listDomains(),
    listEventTypes(),
    listCities(),
    filters.forYou ? readReader() : null,
    listEventTypes(true),
    listCities(true),
    countEventsByTaxonomy(filters.past),
  ]);
  const toOptions = (entries: typeof domains, selected: readonly string[]) =>
    filterOptions(entries, {
      label: (entry) => localizedName(entry, locale),
      counts,
      selected,
      showCounts: !filters.forYou,
    });
  const options = {
    // For you already has its domains: the reader's own.
    domains: filters.forYou ? [] : toOptions(domains, filters.domains),
    types: toOptions(types, filters.types),
    cities: toOptions(cities, filters.cities),
  };
  const names = {
    types: new Map(typeNames.map((entry) => [entry.id, localizedName(entry, locale)])),
    cities: new Map(cityNames.map((entry) => [entry.id, localizedName(entry, locale)])),
  };
  const labels: FilterFieldsLabels = {
    date: tFilters("date"),
    presets: {
      today: tFilters("today"),
      "this-week": tFilters("thisWeek"),
      "this-month": tFilters("thisMonth"),
      custom: tFilters("custom"),
    },
    from: tFilters("from"),
    to: tFilters("to"),
    pickDate: tFilters("pickDate"),
    city: tFilters("city"),
    domain: tFilters("domain"),
    domainHint: tFilters("domainHint"),
    type: tFilters("type"),
    typeHint: tFilters("typeHint"),
    more: (count) => tFilters("more", { count }),
    sponsors: tFilters("sponsors"),
    sponsorsHint: tFilters("sponsorsHint"),
  };
  const cleared = withoutAnyFilter(filters);
  const path = (filtersToShow: CalendarFilters) =>
    getPathname({ locale, href: calendarHref(filtersToShow) });
  const header = (
    <PageHeader title={await getCalendarTitle(filters)} titleClassName="lg:text-[34px]" />
  );
  const tabs = (
    <CalendarTabs
      filters={filters}
      labels={{
        label: t("views.label"),
        upcoming: t("views.upcoming"),
        forYou: t("views.forYou"),
        past: t("views.past"),
      }}
    />
  );

  // Nothing to filter yet: the page explains what it needs and offers events meanwhile.
  const domainIds = new Set(domains.map((entry) => entry.id));
  const followed =
    reader?.status === "ready" ? reader.domainIds.filter((id) => domainIds.has(id)) : [];
  if (filters.forYou && followed.length === 0)
    return (
      <div className="flex flex-col gap-4">
        {header}
        {tabs}
        <ForYouStart
          signedIn={reader?.status === "ready"}
          forYouPath={path(filters)}
          locale={locale}
          now={now}
          names={names}
        />
      </div>
    );

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] lg:items-start">
      <div className="lg:col-start-2 lg:row-start-1">{header}</div>
      <FilterSheet
        action={getPathname({ locale, href: "/events" })}
        reset={
          isNarrowed(filters) ? { href: path(cleared), query: calendarQuery(cleared) } : undefined
        }
        state={JSON.stringify(calendarQuery({ ...filters, cursor: null }))}
        closeHref={`${path(filters)}#${CALENDAR_RESULTS_ID}`}
        buttonClasses={{
          toggle: cn(buttonVariants({ variant: "secondary" }), "bg-card"),
          close: buttonVariants({ variant: "icon" }),
          apply: buttonVariants(),
        }}
        labels={{
          open: tFilters("open", { count: activeFilterNames(filters).length }),
          title: tFilters("title"),
          close: tFilters("close"),
          reset: tFilters("reset"),
          apply: tFilters("apply"),
        }}
        search={
          <SearchField
            id="calendar-search"
            form={FILTERS_FORM_ID}
            label={t("search.label")}
            placeholder={t("search.placeholder")}
            submitLabel={t("search.action")}
            defaultValue={filters.search ?? ""}
          />
        }
      >
        <FilterFields filters={filters} options={options} labels={labels} locale={locale} />
      </FilterSheet>
      <div
        id={CALENDAR_RESULTS_ID}
        className="flex min-w-0 scroll-mt-4 flex-col gap-4 transition-opacity duration-200 aria-busy:opacity-50 motion-reduce:transition-none lg:col-start-2 lg:row-start-3"
      >
        {tabs}
        <ActiveFilterChips filters={filters} options={options} labels={labels} locale={locale} />
        {filters.forYou ? (
          <p className="text-small font-medium">
            {t("forYou.basis", {
              domains: domains
                .filter((entry) => followed.includes(entry.id))
                .map((entry) => localizedName(entry, locale))
                .join(" · "),
            })}{" "}
            <Link
              href="/profile/interests"
              className="inline-flex min-h-11 items-center font-bold underline underline-offset-4 focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {t("forYou.edit")}
            </Link>
          </p>
        ) : null}
        <CalendarResults
          filters={filters}
          query={toListQuery(
            filters,
            { domains, types, cities },
            {
              now,
              timeZone: DEFAULT_TIME_ZONE,
              ...(filters.forYou ? { interestDomainIds: followed } : {}),
            },
          )}
          domainNames={
            new Map(domains.map((entry) => [entry.id, localizedName(entry, locale)] as const))
          }
          ownCity={
            (reader?.status === "ready" && cities.find((entry) => entry.id === reader.cityId)) ||
            null
          }
          locale={locale}
          now={now}
          names={names}
        />
      </div>
    </div>
  );
}

/** Upcoming, for you (phones: the desktop header has it) and past events. */
function CalendarTabs({
  filters,
  labels,
}: {
  filters: CalendarFilters;
  labels: { label: string; upcoming: string; forYou: string; past: string };
}) {
  const view = filters.forYou ? "forYou" : filters.past ? "past" : "upcoming";
  const tabs = [
    { key: "upcoming", next: withFilters(filters, { forYou: false, past: false }) },
    { key: "forYou", next: withFilters(filters, { forYou: true, past: false, domains: [] }) },
    { key: "past", next: withFilters(filters, { forYou: false, past: true }) },
  ] as const;
  return (
    <nav aria-label={labels.label} className={cn("self-start", filters.forYou && "lg:hidden")}>
      <ul className="flex gap-1 rounded-full bg-card p-1">
        {tabs.map((tab) => (
          <li key={tab.key} className={tab.key === "forYou" ? "lg:hidden" : undefined}>
            <Link
              href={calendarHref(tab.next)}
              aria-current={view === tab.key ? "page" : undefined}
              className={TAB}
            >
              {tab.key === "forYou" ? <SparklesIcon aria-hidden className="size-3.75" /> : null}
              {labels[tab.key]}
              <LinkPending busyRegion={CALENDAR_RESULTS_ID} />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

type ListContext = {
  locale: Locale;
  now: Date;
  names: Parameters<typeof EventList>[0]["names"];
};

/** The soonest upcoming events, whatever the filters: what an empty page offers. */
async function soonestEvents(locale: Locale, count: number) {
  const everything = toListQuery(
    emptyCalendarFilters(),
    { domains: [], types: [], cities: [] },
    { now: new Date(0), timeZone: DEFAULT_TIME_ZONE },
  );
  return (await listPublishedEvents(everything, null, locale)).items.slice(0, count);
}

/** For you before it can list anything: signed out, or no field chosen yet. */
async function ForYouStart({
  signedIn,
  forYouPath,
  locale,
  now,
  names,
}: ListContext & { signedIn: boolean; forYouPath: string }) {
  const t = await getTranslations("calendar");
  const events = await soonestEvents(locale, SUGGESTION_COUNT * 2);
  return (
    <>
      <Card className="items-start gap-2 p-5 lg:p-8">
        <h2 className="font-display text-h2">
          {signedIn ? t("forYou.noInterestsTitle") : t("forYou.signInTitle")}
        </h2>
        <p className="max-w-prose text-body">
          {signedIn ? t("forYou.noInterests") : t("forYou.signIn")}
        </p>
        <Link
          href={
            signedIn ? "/profile/interests" : { pathname: "/sign-in", query: { next: forYouPath } }
          }
          className={cn(buttonVariants({ size: "md" }), "mt-2")}
        >
          {signedIn ? t("forYou.chooseAction") : t("forYou.signInAction")}
          <LinkPending />
        </Link>
      </Card>
      <SuggestedEvents
        title={t("upcoming")}
        events={events}
        locale={locale}
        now={now}
        names={names}
      />
    </>
  );
}

type ResultsProps = ListContext & {
  filters: CalendarFilters;
  query: ListQuery;
  domainNames: ReadonlyMap<string, string>;
  ownCity: { id: string; slug: string; names: Record<Locale, string> } | null;
};

async function EmptyResults({
  filters,
  locale,
  now,
  names,
}: ListContext & { filters: CalendarFilters }) {
  const t = await getTranslations("calendar");
  const secondary = buttonVariants({ variant: "secondary" });
  // What the reader chose comes first: their own filters explain an empty list before
  // their interests do.
  const empty = isNarrowed(filters) ? (
    <EmptyState
      message={t("empty.filtered")}
      action={
        <Link
          href={calendarHref(withoutAnyFilter(filters))}
          className={cn(secondary, "max-w-full")}
        >
          {t("empty.clear")}
          <LinkPending busyRegion={CALENDAR_RESULTS_ID} />
        </Link>
      }
    />
  ) : filters.forYou ? (
    <EmptyState
      message={t("forYou.empty")}
      action={
        <Link href="/profile/interests" className={secondary}>
          {t("forYou.editAction")}
        </Link>
      }
    />
  ) : filters.past ? (
    <EmptyState message={t("empty.past")} />
  ) : (
    <EmptyState
      message={t("empty.none")}
      action={
        <Link href={calendarHref(withFilters(filters, { past: true }))} className={secondary}>
          {t("empty.showPast")}
        </Link>
      }
    />
  );
  const suggestions =
    isNarrowed(filters) || filters.forYou || filters.past
      ? await soonestEvents(locale, SUGGESTION_COUNT)
      : [];
  return (
    <>
      {empty}
      <SuggestedEvents
        title={t("suggestions")}
        events={suggestions}
        locale={locale}
        now={now}
        names={names}
      />
    </>
  );
}

async function CalendarResults({
  filters,
  query,
  domainNames,
  ownCity,
  locale,
  now,
  names,
}: ResultsProps) {
  const t = await getTranslations("calendar");
  const secondary = buttonVariants({ variant: "secondary" });

  // For you opens with the reader's own city, then the rest of the country. Choosing a
  // city, or looking at the past, gives one plain list.
  const splitCity = filters.forYou && !filters.past && filters.cities.length === 0 ? ownCity : null;
  const mainQuery = splitCity ? { ...query, excludedCityIds: [splitCity.id] } : query;
  const [total, nearby, shown, page] = await Promise.all([
    countPublishedEvents(query),
    splitCity ? listPublishedEvents({ ...query, cityIds: [splitCity.id] }, null, locale) : null,
    filters.cursor ? listPublishedEventsThrough(mainQuery, filters.cursor, locale) : [],
    listPublishedEvents(mainQuery, filters.cursor, locale),
  ]);
  const events = [...shown, ...page.items];
  const nearbyEvents = nearby?.items ?? [];
  const listed = [...nearbyEvents, ...events];
  const tCard = await getTranslations("eventCard");

  if (listed.length === 0)
    return <EmptyResults filters={filters} locale={locale} now={now} names={names} />;

  const cityName = splitCity ? localizedName(splitCity, locale) : "";
  const listProps = {
    locale,
    now,
    names,
    source: filters.forYou ? ("for_you" as const) : ("calendar" as const),
    sponsorContact:
      filters.sponsors && !filters.past ? { label: tCard("sponsorContact") } : undefined,
    ...(filters.forYou
      ? {
          reason: (event: EventListItem) => {
            const domain = event.domainId ? domainNames.get(event.domainId) : undefined;
            return domain ? t("forYou.reason", { domain }) : undefined;
          },
        }
      : {}),
  };

  return (
    <>
      <p role="status" className="text-small font-semibold text-muted-foreground">
        {t("count", { count: total })}
      </p>
      <JsonLd
        data={buildItemList(
          listed.map((event) => ({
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
      <JsonLd
        data={buildBreadcrumbs([
          {
            name: (await getTranslations("navigation"))("home"),
            url: absoluteUrl(getPathname({ locale, href: "/" })),
          },
          { name: t("title"), url: absoluteUrl(getPathname({ locale, href: "/events" })) },
        ])}
      />
      {nearbyEvents.length ? (
        <EventList
          events={nearbyEvents}
          label={t("forYou.inCity", { city: cityName })}
          labelVisible
          {...listProps}
        />
      ) : null}
      {splitCity && nearby?.nextCursor ? (
        <Link
          href={calendarHref(withFilters(filters, { cities: [splitCity.slug], cursor: null }))}
          className={cn(secondary, "self-center")}
        >
          {t("forYou.allInCity", { city: cityName })}
          <LinkPending busyRegion={CALENDAR_RESULTS_ID} />
        </Link>
      ) : null}
      {events.length ? (
        <EventList
          events={events}
          {...(filters.cursor ? { firstNewIndex: shown.length } : {})}
          label={splitCity ? t("forYou.elsewhere") : filters.past ? t("past") : t("upcoming")}
          labelVisible={Boolean(splitCity)}
          startIndex={nearbyEvents.length}
          {...listProps}
        />
      ) : null}
      {page.nextCursor ? (
        <Link
          href={{
            pathname: "/events",
            query: calendarQuery({ ...filters, cursor: page.nextCursor }),
            hash: NEXT_EVENTS_ANCHOR,
          }}
          className={cn(secondary, "self-center")}
        >
          {t("loadMore")}
          <LinkPending />
        </Link>
      ) : null}
    </>
  );
}
