import { JsonLd } from "@/components/json-ld";
import { absoluteUrl } from "@/lib/seo/metadata";
import { buildBreadcrumbs, buildItemList } from "@/lib/seo/structured-data";
import { HistoryIcon, SparklesIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/empty-state";
import { LinkPending } from "@/components/link-pending";
import { buttonVariants } from "@/components/ui/button-variants";
import { listOwnInterests } from "@/features/profile/queries";
import { listCities, listDomains, listEventTypes } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { getSession } from "@/lib/authz";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getPathname, Link, type Href } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import {
  activeFilterNames,
  calendarQuery,
  parseCalendarSearchParams,
  toListQuery,
  withFilters,
  type CalendarFilters,
} from "../lib/calendar-filters";
import { CALENDAR_RESULTS_ID } from "../lib/calendar-form";
import { listPublishedEvents, listPublishedEventsThrough } from "../queries";
import { ActiveFilterChips } from "./active-filter-chips";
import { EventList, NEXT_EVENTS_ANCHOR } from "./event-list";
import { FilterFields, type FilterFieldsLabels } from "./filter-fields";
import { FilterSheet } from "./filter-sheet";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  /** The page title: above the filters on phones, atop the results column on desktop. */
  header: ReactNode;
};

type Interests = { status: "signed_out" } | { status: "ready"; domainIds: string[] };

/** Request-time and private: never call from a cached function. */
async function readInterests(): Promise<Interests> {
  const session = await getSession();
  if (!session.ok) return { status: "signed_out" };
  return { status: "ready", domainIds: await listOwnInterests() };
}

const TAB =
  "inline-flex min-h-10.5 items-center gap-1.5 rounded-full px-4 text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground";

const calendarHref = (filters: CalendarFilters) => ({
  pathname: "/events" as const,
  query: calendarQuery(filters),
});

/**
 * The calendar body: everything that depends on the URL query or the reader. It
 * runs at request time inside the page's Suspense boundary; its data comes from the
 * cached taxonomy and event-list reads, and for-you adds the reader's own interests.
 */
export async function Calendar({ searchParams, header }: Props) {
  const filters = parseCalendarSearchParams(await searchParams);
  const locale: Locale = await getLocale();
  // Request time: date presets and registration hints depend on the current instant.
  await connection();
  const now = new Date();
  const t = await getTranslations("calendar");
  const tFilters = await getTranslations("calendar.filters");
  const [domains, types, cities, interests, typeNames, cityNames] = await Promise.all([
    listDomains(),
    listEventTypes(),
    listCities(),
    filters.forYou ? readInterests() : null,
    listEventTypes(true),
    listCities(true),
  ]);
  const toOptions = (entries: typeof domains) =>
    entries.map((entry) => ({ slug: entry.slug, label: localizedName(entry, locale) }));
  const options = {
    domains: toOptions(domains),
    types: toOptions(types),
    cities: toOptions(cities),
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
    type: tFilters("type"),
    sponsors: tFilters("sponsors"),
    sponsorsHint: tFilters("sponsorsHint"),
  };
  const cleared = withFilters(filters, {
    domains: [],
    types: [],
    cities: [],
    date: { kind: "any" },
    sponsors: false,
  });
  const path = (filtersToShow: CalendarFilters) =>
    getPathname({ locale, href: calendarHref(filtersToShow) });
  const activeCount = activeFilterNames(filters).length;

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
      <div className="lg:col-start-2 lg:row-start-1">{header}</div>
      <FilterSheet
        action={getPathname({ locale, href: "/events" })}
        resetHref={path(cleared)}
        closeHref={`${path(filters)}#${CALENDAR_RESULTS_ID}`}
        buttonClasses={{
          toggle: buttonVariants({ size: "md" }),
          close: buttonVariants({ variant: "icon" }),
          apply: buttonVariants(),
        }}
        labels={{
          open: tFilters("open", { count: activeCount }),
          title: tFilters("title"),
          close: tFilters("close"),
          reset: tFilters("reset"),
          apply: tFilters("apply"),
        }}
      >
        <FilterFields filters={filters} options={options} labels={labels} locale={locale} />
      </FilterSheet>
      <div
        id={CALENDAR_RESULTS_ID}
        className="flex min-w-0 scroll-mt-4 flex-col gap-4 transition-opacity duration-200 aria-busy:opacity-50 motion-reduce:transition-none lg:col-start-2 lg:row-start-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label={t("views.label")}>
            <ul className="flex gap-1 rounded-full bg-card p-1">
              <li>
                <Link
                  href={calendarHref(withFilters(filters, { forYou: false }))}
                  aria-current={filters.forYou ? undefined : "page"}
                  className={TAB}
                >
                  {t("views.all")}
                  <LinkPending busyRegion={CALENDAR_RESULTS_ID} />
                </Link>
              </li>
              <li>
                <Link
                  href={calendarHref(withFilters(filters, { forYou: true }))}
                  aria-current={filters.forYou ? "page" : undefined}
                  className={TAB}
                >
                  <SparklesIcon aria-hidden className="size-3.75" />
                  {t("views.forYou")}
                  <LinkPending busyRegion={CALENDAR_RESULTS_ID} />
                </Link>
              </li>
            </ul>
          </nav>
          <Link
            href={calendarHref(withFilters(filters, { past: !filters.past }))}
            className="inline-flex min-h-11 items-center gap-1.5 text-small font-bold underline underline-offset-4 focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <HistoryIcon aria-hidden className="size-4" />
            {filters.past ? t("upcoming") : t("past")}
            <LinkPending busyRegion={CALENDAR_RESULTS_ID} />
          </Link>
        </div>
        <ActiveFilterChips filters={filters} options={options} labels={labels} locale={locale} />
        <CalendarResults
          filters={filters}
          interests={interests}
          locale={locale}
          now={now}
          names={names}
          taxonomy={{ domains, types, cities }}
          clearedHref={calendarHref(cleared)}
          forYouPath={path(withFilters(filters, {}))}
        />
      </div>
    </div>
  );
}

type ResultsProps = {
  filters: CalendarFilters;
  interests: Interests | null;
  locale: Locale;
  now: Date;
  names: Parameters<typeof EventList>[0]["names"];
  taxonomy: Parameters<typeof toListQuery>[1];
  clearedHref: Href;
  forYouPath: string;
};

async function CalendarResults({
  filters,
  interests,
  locale,
  now,
  names,
  taxonomy,
  clearedHref,
  forYouPath,
}: ResultsProps) {
  const t = await getTranslations("calendar");
  const secondary = cn(buttonVariants({ variant: "secondary" }));

  if (filters.forYou && interests?.status === "signed_out")
    return (
      <EmptyState
        message={t("forYou.signIn")}
        action={
          <Link href={{ pathname: "/sign-in", query: { next: forYouPath } }} className={secondary}>
            {t("forYou.signInAction")}
          </Link>
        }
      />
    );
  if (filters.forYou && interests?.status === "ready" && interests.domainIds.length === 0)
    return (
      <EmptyState
        message={t("forYou.noInterests")}
        action={
          <Link href="/profile/interests" className={secondary}>
            {t("forYou.chooseAction")}
          </Link>
        }
      />
    );

  const query = toListQuery(filters, taxonomy, {
    now,
    timeZone: DEFAULT_TIME_ZONE,
    ...(interests?.status === "ready" ? { interestDomainIds: interests.domainIds } : {}),
  });
  // For-you with only retired domains: nothing matches, rather than everything.
  if (filters.forYou && query.domainIds.length === 0)
    return (
      <EmptyState
        message={t("forYou.empty")}
        action={
          <Link href="/profile/interests" className={secondary}>
            {t("forYou.editAction")}
          </Link>
        }
      />
    );

  const [shown, page] = await Promise.all([
    filters.cursor ? listPublishedEventsThrough(query, filters.cursor, locale) : [],
    listPublishedEvents(query, filters.cursor, locale),
  ]);
  const events = [...shown, ...page.items];
  const tCard = await getTranslations("eventCard");

  if (events.length === 0) {
    if (filters.forYou)
      return (
        <EmptyState
          message={t("forYou.empty")}
          action={
            <Link href="/profile/interests" className={secondary}>
              {t("forYou.editAction")}
            </Link>
          }
        />
      );
    if (activeFilterNames(filters).length > 0)
      return (
        <EmptyState
          message={t("empty.filtered")}
          action={
            <Link href={clearedHref} className={secondary}>
              {t("empty.clear")}
              <LinkPending busyRegion={CALENDAR_RESULTS_ID} />
            </Link>
          }
        />
      );
    if (filters.past) return <EmptyState message={t("empty.past")} />;
    return (
      <EmptyState
        message={t("empty.none")}
        action={
          <Link href={calendarHref(withFilters(filters, { past: true }))} className={secondary}>
            {t("empty.showPast")}
          </Link>
        }
      />
    );
  }

  return (
    <>
      <JsonLd
        data={buildItemList(
          events.map((event) => ({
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
      <EventList
        events={events}
        {...(filters.cursor ? { firstNewIndex: shown.length } : {})}
        locale={locale}
        now={now}
        names={names}
        source={filters.forYou ? "for_you" : "calendar"}
        label={filters.past ? t("past") : t("upcoming")}
        sponsorContact={
          filters.sponsors && !filters.past ? { label: tCard("sponsorContact") } : undefined
        }
      />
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
