import { BadgeCheckIcon, ExternalLinkIcon, MailIcon, PhoneIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type * as React from "react";

import { EmptyState } from "@/components/empty-state";
import { EventCard } from "@/components/event-card";
import { JsonLd } from "@/components/json-ld";
import { CloudImage } from "@/components/media/cloud-image";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { countOrganizerEvents, listOrganizerEvents } from "@/features/events/queries";
import { whenLabels } from "@/features/events/lib/when-labels";
import { initialsOf } from "@/features/profile/lib/initials";
import { listCities } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { EVENTS, type Locale } from "@/lib/config";
import { contentProps } from "@/lib/i18n/content-language";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { absoluteUrl } from "@/lib/seo/metadata";
import { buildOrganization } from "@/lib/seo/structured-data";
import { cn } from "@/lib/utils";

import type { getPublicOrganizerBySlug } from "../queries";
import { type PublicContact, publicContacts } from "../lib/public-contacts";
import { OrganizerWebsiteLink } from "./organizer-website-link";

type Organizer = NonNullable<Awaited<ReturnType<typeof getPublicOrganizerBySlug>>>;
type OrganizerEvent = Awaited<ReturnType<typeof listOrganizerEvents>>[number];

const CONTACT_ICONS = { phone: PhoneIcon, email: MailIcon, website: ExternalLinkIcon };

/** The first `organizerPageSize` items, then the rest behind a "Voir les N" disclosure. */
function Disclosed<T>({
  items,
  summary,
  render,
}: {
  items: readonly T[];
  summary: string;
  render: (items: readonly T[], first: boolean) => React.ReactNode;
}) {
  const first = items.slice(0, EVENTS.organizerPageSize);
  const rest = items.slice(EVENTS.organizerPageSize);
  return (
    <>
      {render(first, true)}
      {rest.length ? (
        <details className="group">
          <summary
            className={cn(
              buttonVariants({ variant: "secondary" }),
              "w-full cursor-pointer list-none bg-card group-open:hidden sm:w-auto sm:self-start [&::-webkit-details-marker]:hidden",
            )}
          >
            {summary}
          </summary>
          {render(rest, false)}
        </details>
      ) : null}
    </>
  );
}

/** An approved organizer's public page: profile, upcoming events and past events. */
export async function OrganizerProfile({
  organizer,
  locale,
}: {
  organizer: Organizer;
  locale: Locale;
}) {
  const t = await getTranslations("organizerPage");
  const tCard = await getTranslations("eventCard");
  const tTypes = await getTranslations("organizerApplication.types");
  const [upcoming, past, counts, cities] = await Promise.all([
    listOrganizerEvents(organizer.id, false, locale),
    listOrganizerEvents(organizer.id, true, locale),
    countOrganizerEvents(organizer.id),
    listCities(true),
  ]);
  const cityName = (id: string | null) => {
    const city = cities.find((entry) => entry.id === id);
    return city ? localizedName(city, locale) : undefined;
  };
  const contacts = publicContacts(organizer);
  const typeLabels = {
    company: tTypes("company"),
    association: tTypes("association"),
    public_body: tTypes("public_body"),
    school: tTypes("school"),
    individual: tTypes("individual"),
    other: tTypes("other"),
  };
  const contactLabels = { phone: t("call"), email: t("email"), website: t("website") };
  const facts = [
    organizer.organizationType ? typeLabels[organizer.organizationType] : null,
    cityName(organizer.cityId),
    counts.held ? t("eventsHeld", { count: counts.held }) : null,
  ].filter((fact) => fact !== null && fact !== undefined);
  const pageUrl = absoluteUrl(
    getPathname({
      locale,
      href: { pathname: "/organizers/[slug]", params: { slug: organizer.slug } },
    }),
  );

  const contactButton = (contact: PublicContact, index: number) => {
    const Icon = CONTACT_ICONS[contact.kind];
    const className = cn(
      buttonVariants({ variant: "secondary" }),
      "flex-1 lg:h-11 lg:flex-none lg:px-4",
      // The first channel is the page's main action, lime everywhere.
      index === 0 ? "bg-brand-lime hover:bg-brand-lime/85" : "bg-muted lg:bg-card",
    );
    const label = contactLabels[contact.kind];
    const icon = (
      <Icon aria-hidden className={contact.kind === "website" ? "rtl:-scale-x-100" : undefined} />
    );
    return contact.kind === "website" ? (
      <OrganizerWebsiteLink key={contact.kind} href={contact.href} className={className}>
        {icon}
        {label}
      </OrganizerWebsiteLink>
    ) : (
      <a key={contact.kind} href={contact.href} className={className}>
        {icon}
        {label}
      </a>
    );
  };

  const eventCards = (events: readonly OrganizerEvent[], first: boolean) => (
    <ul
      className={cn(
        "grid gap-2.5 sm:grid-cols-2 lg:gap-4",
        // Beside the past list the column is two thirds wide; alone it is the full width.
        past.length ? "lg:grid-cols-2" : "lg:grid-cols-3",
        upcoming.length === 1 && "sm:grid-cols-1 lg:grid-cols-1",
      )}
    >
      {events.map((event, index) => {
        const when = whenLabels(event, {
          locale,
          ongoing: {
            untilDay: (day) => tCard("ongoingUntilDay", { day }),
            untilTime: (time) => tCard("ongoingUntilTime", { time }),
          },
        });
        const city = cityName(event.cityId);
        const price =
          event.entryType === "free" ? tCard("free") : event.priceText?.trim() || tCard("paid");
        return (
          <li key={event.id}>
            <EventCard
              variant="listing"
              href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
              title={event.title}
              titleLocale={event.titleLocale}
              tone="default"
              day={when.day}
              month={when.month}
              dateLabel={when.full}
              whenLabel={when.beside}
              whenAloneLabel={when.alone}
              {...(event.status === "cancelled" ? { stateLabel: t("cancelled") } : {})}
              tags={[price]}
              cover={
                event.coverPublicId ? (
                  <CloudImage
                    family="cover"
                    publicId={event.coverPublicId}
                    alt=""
                    sizes="(min-width: 1024px) 800px, (min-width: 640px) 50vw, 100vw"
                    priority={first && index === 0 && !organizer.logoPublicId}
                    className="size-full"
                  />
                ) : (
                  <span aria-hidden className="block size-full bg-muted" />
                )
              }
              {...(city ? { city } : {})}
              // Alone in a wide row: a flatter cover instead of a 16:9 block.
              {...(upcoming.length === 1 ? { coverClassName: "sm:aspect-[21/9]" } : {})}
            />
          </li>
        );
      })}
    </ul>
  );

  const pastRows = (events: readonly OrganizerEvent[]) => (
    <Card span="full" padding="none" className="px-4">
      <ul className="divide-y divide-border">
        {events.map((event) => {
          const format = getAppFormatter({ locale, timeZone: event.timezone });
          const cancelled = event.status === "cancelled";
          return (
            <li key={event.id}>
              <Link
                href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
                className="flex min-h-12 items-center justify-between gap-3 py-3 hover:underline"
              >
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span
                    {...contentProps(
                      event.titleLocale,
                      cn("text-small font-semibold", cancelled && "text-muted-foreground"),
                    )}
                  >
                    {event.title}
                  </span>
                  {cancelled ? <Badge variant="muted">{t("cancelled")}</Badge> : null}
                </span>
                <time className="shrink-0 text-caption font-medium text-muted-foreground">
                  {format.dateTime(event.startsAt, "eventCardDate")}
                </time>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );

  const heading = (id: string, label: string, count: number) => (
    <h2 id={id} className="flex items-baseline gap-2 font-display text-h2 font-extrabold">
      {label}
      {count ? (
        <span className="font-sans text-body font-bold text-muted-foreground">{count}</span>
      ) : null}
    </h2>
  );

  return (
    <div className="flex flex-col gap-8 lg:gap-10">
      <JsonLd
        data={buildOrganization({
          name: organizer.name,
          url: pageUrl,
          description: organizer.description,
          sameAs: contacts.filter((c) => c.kind === "website").map((c) => c.href),
        })}
      />
      {/* Phones: an ink name tile, then a white tile with the description and contacts.
          Desktops: one ink tile (avatar | name, facts and description | buttons): the
          two tiles become `contents` of this grid, so nothing is rendered twice. */}
      <div className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-x-6 lg:gap-y-3 lg:rounded-xl lg:bg-primary lg:p-8 lg:text-primary-foreground">
        <Card tone="primary" span="full" className="flex-row items-center gap-4 p-4 lg:contents">
          {organizer.logoPublicId ? (
            <CloudImage
              family="logo"
              publicId={organizer.logoPublicId}
              alt=""
              sizes="(min-width: 1024px) 112px, 72px"
              priority
              className="size-18 shrink-0 rounded-md lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:size-28 lg:rounded-3xl"
            />
          ) : (
            <span
              aria-hidden
              className="flex size-18 shrink-0 items-center justify-center rounded-md bg-brand-lime font-display text-2xl font-extrabold text-foreground lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:size-28 lg:rounded-3xl lg:text-[40px]"
            >
              {initialsOf({ firstName: null, lastName: null, name: organizer.name })}
            </span>
          )}
          <div className="flex min-w-0 flex-col gap-1.5 lg:col-start-2 lg:row-start-1 lg:self-end">
            <h1
              className="font-display text-h1 font-extrabold break-words lg:text-title"
              dir="auto"
            >
              {organizer.name}
            </h1>
            <p className="flex items-center gap-1.5 text-small font-bold lg:text-body">
              <BadgeCheckIcon aria-hidden className="size-4.5 shrink-0 text-brand-lime lg:size-5" />
              {t("verified")}
            </p>
            {facts.length ? (
              // One line of text: a no-break space keeps each "·" after the fact before it,
              // so a wrapped line never starts with a separator.
              <p className="text-small text-on-primary-muted">{facts.join("\u00a0· ")}</p>
            ) : null}
          </div>
        </Card>

        {organizer.description || contacts.length ? (
          <Card span="full" className="gap-3 lg:contents">
            {organizer.description ? (
              <p
                className="whitespace-pre-line lg:col-start-2 lg:row-start-2 lg:max-w-[70ch] lg:self-start lg:text-on-primary-muted"
                dir="auto"
              >
                {organizer.description}
              </p>
            ) : null}
            {contacts.length ? (
              <div className="flex flex-wrap gap-2 lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:flex-col lg:gap-2.5">
                {contacts.map(contactButton)}
              </div>
            ) : null}
          </Card>
        ) : null}
      </div>

      <div
        className={cn(
          "flex flex-col gap-8",
          past.length &&
            "lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start lg:gap-6",
        )}
      >
        <section aria-labelledby="organizer-upcoming" className="flex flex-col gap-2.5 lg:gap-4">
          {heading("organizer-upcoming", t("upcoming"), counts.upcoming)}
          {upcoming.length ? (
            <Disclosed
              items={upcoming}
              summary={t("showAllUpcoming", { count: counts.upcoming })}
              render={eventCards}
            />
          ) : (
            <EmptyState
              message={t("noUpcoming")}
              action={
                <Link
                  href="/events"
                  className={cn(buttonVariants({ variant: "secondary" }), "bg-muted")}
                >
                  {t("browseEvents")}
                </Link>
              }
            />
          )}
        </section>

        {past.length ? (
          <section aria-labelledby="organizer-past" className="flex flex-col gap-2.5 lg:gap-4">
            {heading("organizer-past", t("past"), counts.past)}
            <Disclosed
              items={past}
              summary={t("showAllPast", { count: counts.past })}
              render={pastRows}
            />
          </section>
        ) : null}
      </div>
    </div>
  );
}
