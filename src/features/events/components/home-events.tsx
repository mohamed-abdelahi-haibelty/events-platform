import { MicIcon, SparklesIcon, SlidersHorizontalIcon } from "lucide-react";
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
import { Link, type Href } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { ListQuery } from "../lib/calendar-filters";
import { lcpCoverIndex } from "../lib/lcp-cover";
import { countUpcomingEvents, listPublishedEvents } from "../queries";
import { CardClickTracker } from "./card-click-tracker";
import { EventListCard, toneAt } from "./event-list-card";

/** How many upcoming events the home page shows before "See all". */
const HOME_EVENT_COUNT = 5;
/** Desktop shortcut row: this many city and domain chips between the fixed shortcuts. */
const DESKTOP_CITY_CHIPS = 1;
const DESKTOP_DOMAIN_CHIPS = 3;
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

/** The desktop grid's green invitation to organizers (phones get the page's own tile). */
function OrganizerTile({ labels }: { labels: { title: string; body: string; action: string } }) {
  return (
    <Card tone="green" className="w-full justify-between gap-4 p-6">
      <MicIcon aria-hidden className="size-6 text-brand-lime" />
      <div className="flex flex-col gap-1.5">
        <h3 className="font-display text-[22px] leading-[1.1] font-extrabold tracking-[-0.02em]">
          {labels.title}
        </h3>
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
  const [total, page, domains, types, cities] = await Promise.all([
    countUpcomingEvents(),
    listPublishedEvents(UPCOMING, null, locale),
    listDomains(),
    listEventTypes(true),
    listCities(true),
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

  return (
    <>
      <Card
        tone="primary"
        span="full"
        className="gap-2 p-5 lg:col-span-4 lg:min-h-44 lg:justify-start lg:p-8"
      >
        <h1 className="max-w-xl font-display text-display lg:max-w-125 lg:text-5xl lg:leading-none lg:tracking-[-0.035em]">
          {t("title", { count: total })}
        </h1>
      </Card>
      {/* Desktop only: phones reach the install guide from the information menu. */}
      <Card tone="lime" className="hidden justify-between gap-0 p-6 lg:col-span-2 lg:flex">
        <Logo decorative size={88} motion="bob" />
        <div className="flex flex-col items-start gap-1.5">
          <h2 className="font-display text-[22px] leading-[1.1] font-extrabold tracking-[-0.02em]">
            {t("installTitle")}
          </h2>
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
            <Link href={{ pathname: "/events", query: { date: "this-week" } }} className={CHIP}>
              {t("thisWeek")}
              <LinkPending />
            </Link>
          </li>
          {/* Desktop: the first cities and domains join the row (phones list them below). */}
          {cities.slice(0, DESKTOP_CITY_CHIPS).map((entry) => (
            <li key={entry.id} className="hidden shrink-0 lg:block">
              <Link href={{ pathname: "/events", query: { city: entry.slug } }} className={CHIP}>
                {localizedName(entry, locale)}
                <LinkPending />
              </Link>
            </li>
          ))}
          {domains.slice(0, DESKTOP_DOMAIN_CHIPS).map((entry) => (
            <li key={entry.id} className="hidden shrink-0 lg:block">
              <Link href={{ pathname: "/events", query: { domain: entry.slug } }} className={CHIP}>
                {localizedName(entry, locale)}
                <LinkPending />
              </Link>
            </li>
          ))}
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
        {/* The desktop grid has no visible heading: it stays for screen readers. */}
        <SectionHeading
          title={t("upcoming")}
          link={{ href: "/events", label: t("seeAll") }}
          className="lg:hidden"
        />
        <h2 className="sr-only hidden lg:block">{t("upcoming")}</h2>
        {events.length === 0 ? (
          <>
            <EmptyState message={t("empty")} />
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
                    tone={index === 0 ? "default" : toneAt(index - 1)}
                    priority={index === coverIndex}
                    homeLayout={index === 0 ? "featured" : index < 3 ? "side" : "bottom"}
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
      <section className="col-span-full flex flex-col gap-2 lg:hidden">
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
      <section className="col-span-full flex flex-col gap-2 lg:hidden">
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
