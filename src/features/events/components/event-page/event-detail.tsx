import { Breadcrumbs, breadcrumbItem } from "@/components/breadcrumbs";
import { JsonLd } from "@/components/json-ld";
import { absoluteUrl } from "@/lib/seo/metadata";
import { buildEvent } from "@/lib/seo/structured-data";
import { DEFAULT_COUNTRY_CODE, DEFAULT_OG_IMAGE_PATH } from "@/lib/config";
import { ogImageUrl, deliveryUrl } from "@/lib/cloudinary/url";
import {
  CalendarIcon,
  CalendarPlusIcon,
  ExternalLinkIcon,
  GlobeIcon,
  HandshakeIcon,
  InfoIcon,
  MapPinIcon,
  MessageCircleIcon,
  UsersIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";

import { DateBadge } from "@/components/date-badge";
import { Logo } from "@/components/logo";
import { CloudImage } from "@/components/media/cloud-image";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card, CardTitle } from "@/components/ui/card";
import { listCities, listDomains, listEventTypes } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import type { Locale } from "@/lib/config";
import { getDirection } from "@/lib/i18n/direction";
import { getAppFormatter } from "@/lib/i18n/format";
import { mapsUrl } from "@/features/events/lib/maps-url";
import { initialsOf } from "@/features/profile/lib/initials";
import { Link, type Href } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { calendarEntryFor, eventCanonicalUrl } from "../../calendar-entry";
import { googleCalendarUrl, outlookCalendarUrl } from "../../lib/calendar-export";
import { ctaContact, getEventCta } from "../../lib/event-cta";
import { shareTargets, withShareSource } from "../../lib/share";
import type { PublicEvent } from "../../queries";
import { AnalyticsClicks, EventViewTracker } from "./event-analytics";
import { EventCtaRegion } from "./event-cta-region";
import { RegisteredCount } from "./registered-count";
import { ShareSheet } from "./share-sheet";

type Props = {
  event: PublicEvent;
  locale: Locale;
  now: Date;
  /**
   * A preview (organizer's review step, moderation): the same page without structured
   * data, view tracking, the live registered count or the floating call-to-action bar
   * (the caller makes it inert).
   */
  preview?: boolean;
};

const CHIP =
  "inline-flex h-9 items-center rounded-full bg-muted px-3.5 text-small font-semibold hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:hover:translate-y-0";
const LINK = "font-semibold underline underline-offset-4";

function httpsUrl(value: string | null) {
  if (!value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function InfoTile({
  tone,
  icon,
  label,
  children,
}: {
  tone: "lime" | "peach" | "sky" | "default";
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <Card
      tone={tone}
      span={1}
      className="gap-1.5 rounded-md p-3 lg:rounded-[18px] lg:p-4 [&_svg]:size-5"
    >
      {icon}
      <h2 className="text-[11px] font-bold tracking-[0.04em] uppercase">{label}</h2>
      <div className="font-display text-sm leading-tight font-extrabold lg:text-base lg:leading-tight">
        {children}
      </div>
    </Card>
  );
}

/**
 * The public event page: everything about one event, from cached reads. Only the call
 * to action and the past/cancelled marks depend on `now` (request time).
 */
export async function EventDetail({ event, locale, now, preview = false }: Props) {
  const t = await getTranslations("eventPage");
  const [domains, types, cities] = await Promise.all([
    listDomains(true),
    listEventTypes(true),
    listCities(true),
  ]);
  const domain = domains.find((entry) => entry.id === event.domainId);
  const type = types.find((entry) => entry.id === event.eventTypeId);
  const city = cities.find((entry) => entry.id === event.cityId);
  const cityName = city ? localizedName(city, locale) : undefined;
  const format = getAppFormatter({ locale, timeZone: event.timezone });
  const time = (date: Date) => format.dateTime(date, "eventTime");
  const formatInstant = (date: Date) =>
    t("dateAt", { date: format.dateTime(date, "eventDayMonth"), time: time(date) });
  const { translation, organizer } = event;
  const cta = getEventCta({ ...event, contact: ctaContact(event, organizer) }, now);
  const isPast = event.status === "published" && now > event.endsAt;
  const multiDay = event.days.length > 1;

  const canonical = eventCanonicalUrl(event.slug, locale);
  const share = shareTargets(translation.title, canonical);
  const exportEvent = await calendarEntryFor(event, locale);
  const location = exportEvent.location;
  const icsHref = `/api/events/${encodeURIComponent(event.slug)}/ics?locale=${locale}`;
  const maps = mapsUrl(event, cityName);
  // The event's own website (set by its organizer), else the organizer's (registered or not).
  const organizerWebsite = httpsUrl(
    event.websiteUrl ?? organizer?.websiteUrl ?? event.organizerWebsiteUrl ?? null,
  );
  // An event added by the platform names its organizer (if known) and states its source.
  const seeded = event.organizerId === null;
  const sourceUrl = httpsUrl(event.sourceUrl);
  const price = event.entryType === "free" ? t("free") : event.priceText?.trim() || t("paid");
  const secondary = buttonVariants({ variant: "secondary", width: "full" });
  const languages: Record<Locale, string> = {
    fr: t("languages.fr"),
    ar: t("languages.ar"),
    en: t("languages.en"),
  };

  const chips: { key: string; label: string; href?: Href; tone?: string }[] = [
    ...(domain
      ? [
          {
            key: "domain",
            label: localizedName(domain, locale),
            href: { pathname: "/events/domain/[slug]", params: { slug: domain.slug } } as Href,
            tone: "bg-brand-lime",
          },
        ]
      : []),
    ...(type
      ? [
          {
            key: "type",
            label: localizedName(type, locale),
            href: { pathname: "/events/type/[slug]", params: { slug: type.slug } } as Href,
          },
        ]
      : []),
    ...(city && cityName
      ? [
          {
            key: "city",
            label: cityName,
            href: { pathname: "/events/city/[slug]", params: { slug: city.slug } } as Href,
          },
        ]
      : []),
    { key: "price", label: price },
  ];

  const calendarMenu = (button: string) => (
    <AnalyticsClicks className="contents">
      <details className="group relative">
        <summary className={cn(button, "list-none [&::-webkit-details-marker]:hidden")}>
          <CalendarPlusIcon aria-hidden />
          {t("calendar.button")}
        </summary>
        <ul className="absolute end-0 bottom-full z-20 mb-2 flex w-64 flex-col rounded-md bg-popover p-1.5 shadow-popover lg:top-full lg:bottom-auto lg:mt-2 lg:mb-0">
          {(
            [
              ["ics", icsHref, t("calendar.ics")],
              ["google", googleCalendarUrl(exportEvent), t("calendar.google")],
              ["outlook", outlookCalendarUrl(exportEvent), t("calendar.outlook")],
            ] as const
          ).map(([method, url, label]) => (
            <li key={method}>
              <a
                href={url}
                data-analytics={`calendar:${method}`}
                {...(method === "ics"
                  ? { download: `${event.slug}.ics` }
                  : { target: "_blank", rel: "noopener noreferrer" })}
                className="flex min-h-11 items-center rounded-sm px-3 text-small font-semibold hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </AnalyticsClicks>
  );

  const shareRow = (button: string) => (
    <div className="grid grid-cols-2 gap-2">
      <AnalyticsClicks className="contents">
        <a
          href={share.whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          data-analytics="share:whatsapp"
          aria-label={t("share.whatsapp")}
          className={button}
        >
          <MessageCircleIcon aria-hidden />
          {t("share.whatsappShort")}
        </a>
      </AnalyticsClicks>
      {calendarMenu(button)}
    </div>
  );

  // An event added by the platform: its source and the claim offer. Phones show them in
  // the page column; desktops in the side column, as the design places them.
  const seededNotes = (desktop: boolean) => (
    <>
      <Card
        tone="muted"
        span="full"
        className={cn("flex-row items-start gap-3 text-small", desktop && "rounded-xl p-5")}
      >
        <GlobeIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p>
          {/* The source keeps its own direction inside the sentence. */}
          {t.rich("source.text", {
            label: event.sourceLabel ?? "",
            source: (chunks) => <bdi>{chunks}</bdi>,
          })}{" "}
          {sourceUrl ? (
            <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
              {t("source.link")}
            </a>
          ) : null}
        </p>
      </Card>
      {event.status === "published" && !isPast ? (
        <Card span="full" className={cn("gap-1.5", desktop && "rounded-xl p-5")}>
          <CardTitle className="text-h3">{t("claim.title")}</CardTitle>
          <p className="text-small text-muted-foreground">{t("claim.text")}</p>
          <div className={cn("flex flex-col gap-2", desktop && "items-start")}>
            <Link
              href={{ pathname: "/claim", query: { event: event.slug } }}
              className={
                desktop
                  ? cn(LINK, "inline-flex min-h-11 items-center text-sm")
                  : buttonVariants({ variant: "secondary" })
              }
            >
              {t("claim.link")}
            </Link>
            {organizerWebsite ? (
              <a
                href={organizerWebsite}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(LINK, "inline-flex items-center gap-1 text-small")}
              >
                {t("organizerWebsite")}
                <span className="sr-only">{t("newTab")}</span>
                <ExternalLinkIcon aria-hidden className="size-3.5 rtl:-scale-x-100" />
              </a>
            ) : null}
          </div>
        </Card>
      ) : null}
    </>
  );

  const navigation = await getTranslations("navigation");
  const crumbs = [
    breadcrumbItem(navigation("home"), "/", locale),
    breadcrumbItem(navigation("events"), "/events", locale),
    breadcrumbItem(
      translation.title,
      { pathname: "/events/[slug]", params: { slug: event.slug } },
      locale,
    ),
  ];
  const structured = buildEvent({
    name: translation.title,
    description: translation.description ?? translation.summary ?? translation.title,
    url: canonical,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    timezone: event.timezone,
    status: event.status === "cancelled" ? "cancelled" : "published",
    images: event.coverPublicId
      ? [ogImageUrl(event.coverPublicId), deliveryUrl("cover_wide", event.coverPublicId)]
      : [absoluteUrl(DEFAULT_OG_IMAGE_PATH)],
    location: {
      name: event.venueName,
      address: event.venueAddress,
      ...(cityName ? { city: cityName } : {}),
      country: DEFAULT_COUNTRY_CODE,
    },
    ...(organizer
      ? {
          organizer: {
            name: organizer.name,
            url: absoluteUrl(
              breadcrumbItem(
                organizer.name,
                { pathname: "/organizers/[slug]", params: { slug: organizer.slug } },
                locale,
              ).url,
            ),
          },
        }
      : {}),
    free: event.entryType === "free",
    availability:
      cta.kind === "full" ||
      cta.kind === "closed" ||
      cta.kind === "cancelled" ||
      cta.kind === "past"
        ? "SoldOut"
        : cta.kind === "not_open"
          ? "PreOrder"
          : "InStock",
    registrationOpensAt: event.registrationOpensAt,
  });
  return (
    <article className="flex flex-col gap-2.5 lg:grid lg:grid-cols-[minmax(0,1fr)_392px] lg:items-start lg:gap-4">
      {preview ? null : <JsonLd data={structured} />}
      <div className="lg:col-span-2">
        <Breadcrumbs items={crumbs} locale={locale} />
      </div>
      {preview ? null : <EventViewTracker />}
      <div className="flex min-w-0 flex-col gap-2.5 lg:gap-4">
        {event.status === "cancelled" ? (
          <div
            role="status"
            className="flex gap-3 rounded-md bg-destructive p-4 text-destructive-foreground"
          >
            <InfoIcon aria-hidden className="size-5 shrink-0" />
            <div>
              <p className="font-bold">{t("cancelled.title")}</p>
              <p className="text-small">{t("cancelled.text")}</p>
            </div>
          </div>
        ) : isPast ? (
          <div role="status" className="flex gap-3 rounded-md bg-muted p-4">
            <InfoIcon aria-hidden className="size-5 shrink-0" />
            <div className="flex flex-col gap-1">
              <p className="font-bold">{t("past.title")}</p>
              {organizer ? (
                <Link
                  href={{ pathname: "/organizers/[slug]", params: { slug: organizer.slug } }}
                  className={cn(LINK, "text-small")}
                >
                  {t("past.organizerLink", { organizer: organizer.name })}
                </Link>
              ) : (
                <Link href="/events" className={cn(LINK, "text-small")}>
                  {t("past.calendarLink")}
                </Link>
              )}
            </div>
          </div>
        ) : null}

        {event.coverPublicId ? (
          <Card padding="image" span="full" className="lg:rounded-xl lg:p-2.5">
            <CloudImage
              family="cover"
              publicId={event.coverPublicId}
              alt=""
              sizes="(min-width: 1280px) 800px, (min-width: 1024px) 60vw, 100vw"
              priority
              className="w-full overflow-hidden rounded-sm lg:rounded-[18px]"
            />
          </Card>
        ) : null}

        <Card span="full" className="gap-3 lg:gap-3.5 lg:rounded-xl lg:p-7">
          <ul className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <li key={chip.key}>
                {chip.href ? (
                  <Link href={chip.href} className={cn(CHIP, chip.tone)}>
                    {chip.label}
                  </Link>
                ) : (
                  <span className={cn(CHIP, "hover:translate-y-0")}>{chip.label}</span>
                )}
              </li>
            ))}
          </ul>
          <div className="flex items-start justify-between gap-3">
            <h1
              lang={translation.locale}
              dir={getDirection(translation.locale)}
              className="min-w-0 font-display text-h1 font-extrabold break-words lg:text-title"
            >
              {translation.title}
            </h1>
          </div>
          {translation.summary ? (
            <p
              lang={translation.locale}
              dir={getDirection(translation.locale)}
              className="text-muted-foreground lg:-mt-1.5 lg:text-[17px] lg:font-medium"
            >
              {translation.summary}
            </p>
          ) : null}
          {translation.locale !== locale ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <GlobeIcon aria-hidden className="size-4 shrink-0" />
              {t("translationNote", { language: languages[translation.locale] })}
            </p>
          ) : null}
        </Card>

        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-4">
          <InfoTile tone="lime" icon={<CalendarIcon aria-hidden />} label={t("info.dates")}>
            {multiDay ? (
              <p>{format.dateTimeRange(event.startsAt, event.endsAt, "eventCardDate")}</p>
            ) : (
              <>
                <p>{format.dateTime(event.startsAt, "eventCardDate")}</p>
                <p dir="ltr" className="text-start">
                  {t("timeRange", { start: time(event.startsAt), end: time(event.endsAt) })}
                </p>
              </>
            )}
          </InfoTile>
          {location || maps || event.isOnline ? (
            <InfoTile tone="peach" icon={<MapPinIcon aria-hidden />} label={t("info.venue")}>
              {event.isOnline ? <p>{t("online")}</p> : null}
              {event.venueName ? <p dir="auto">{event.venueName}</p> : null}
              {event.venueAddress && event.venueAddress.trim() !== event.venueName?.trim() ? (
                <p className="font-sans text-xs font-semibold">{event.venueAddress}</p>
              ) : null}
              {cityName ? <p>{cityName}</p> : null}
              {maps ? (
                <a
                  href={maps}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    LINK,
                    "mt-1 inline-flex min-h-6 items-center gap-1 font-sans text-xs",
                  )}
                >
                  {t("openInMaps")}
                  <ExternalLinkIcon aria-hidden className="size-3.5! rtl:-scale-x-100" />
                </a>
              ) : null}
            </InfoTile>
          ) : null}
          {translation.targetAudience ? (
            <InfoTile tone="sky" icon={<UsersIcon aria-hidden />} label={t("info.audience")}>
              <p lang={translation.locale} dir={getDirection(translation.locale)}>
                {translation.targetAudience}
              </p>
            </InfoTile>
          ) : null}
          <InfoTile
            tone="default"
            icon={<HandshakeIcon aria-hidden />}
            label={organizer || event.organizerName ? t("info.organizer") : t("info.source")}
          >
            <p>{organizer?.name ?? event.organizerName ?? event.sourceLabel}</p>
          </InfoTile>
        </div>

        {multiDay ? (
          <Card span="full" className="gap-2 lg:rounded-xl lg:p-7">
            <CardTitle className="text-h2">{t("schedule")}</CardTitle>
            <ul className="divide-y divide-border">
              {event.days.map((day) => (
                <li key={day.startsAt.toISOString()} className="flex flex-col py-2.5">
                  <span className="text-sm font-medium">
                    {t("dayLine", {
                      date: format.dateTime(day.startsAt, "eventDate"),
                      start: time(day.startsAt),
                      end: time(day.endsAt),
                    })}
                  </span>
                  {day.label ? (
                    <span className="text-xs text-muted-foreground">{day.label}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        {event.seekingSponsors ? (
          <Card tone="green" span="full" className="gap-2 lg:rounded-xl lg:p-7">
            <CardTitle className="text-h3">{t("sponsors.title")}</CardTitle>
            {event.sponsorContactName ? (
              <p className="text-small">
                {t("sponsors.contactName", { name: event.sponsorContactName })}
              </p>
            ) : null}
            <Link
              href={{ pathname: "/events/[slug]/sponsor", params: { slug: event.slug } }}
              className={cn(buttonVariants({ variant: "secondary" }), "self-start")}
            >
              {t("sponsors.button")}
            </Link>
          </Card>
        ) : null}

        {translation.description ? (
          <Card span="full" className="gap-2 lg:rounded-xl lg:p-7">
            <CardTitle className="text-h2">{t("about")}</CardTitle>
            <p
              lang={translation.locale}
              dir={getDirection(translation.locale)}
              className="whitespace-pre-line text-muted-foreground lg:text-base lg:leading-[1.6]"
            >
              {translation.description}
            </p>
          </Card>
        ) : null}

        {translation.program.length ? (
          <Card span="full" className="gap-1 lg:gap-1.5 lg:rounded-xl lg:p-7">
            <CardTitle className="text-h2">{t("programme")}</CardTitle>
            <ol
              lang={translation.locale}
              dir={getDirection(translation.locale)}
              className="divide-y divide-border"
            >
              {translation.program.map((item, index) => (
                <li key={`${item.time}-${index}`} className="flex gap-3 py-2.5 lg:py-2.75">
                  <span
                    dir="ltr"
                    className="w-13 shrink-0 font-display text-sm font-extrabold lg:w-17 lg:text-base"
                  >
                    {item.time}
                  </span>
                  <span className="flex flex-col text-sm font-medium lg:text-body">
                    {item.title}
                    {item.speaker ? (
                      <span className="text-xs text-muted-foreground">{item.speaker}</span>
                    ) : null}
                    {item.description ? (
                      <span className="text-xs text-muted-foreground">{item.description}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        ) : null}

        {seeded ? <div className="contents lg:hidden">{seededNotes(false)}</div> : null}

        <div className="lg:hidden">{shareRow(secondary)}</div>
      </div>

      <aside className="flex flex-col gap-2.5 lg:sticky lg:top-4 lg:gap-4">
        <Card span="full" className="gap-3 lg:gap-3.5 lg:rounded-xl lg:p-5.5">
          <div className="hidden items-center gap-3 lg:flex">
            <DateBadge
              day={format.dateTime(event.startsAt, "eventDayNumber")}
              month={format.dateTime(event.startsAt, "eventMonthShort")}
              desktopSize="panel"
              aria-hidden
            />
            <p className="flex flex-col">
              <span className="font-display text-lg font-extrabold">
                {format.dateTime(event.startsAt, "eventDate")}
              </span>
              <span className="text-small text-muted-foreground lg:text-sm lg:font-medium">
                {[
                  t("timeRange", { start: time(event.startsAt), end: time(event.endsAt) }),
                  cityName,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </p>
          </div>
          <EventCtaRegion
            cta={cta}
            {...(preview ? {} : { eventId: event.id, capacity: event.capacity })}
            slug={event.slug}
            organizer={organizer ? { name: organizer.name, slug: organizer.slug } : null}
            formatInstant={formatInstant}
            inline={preview}
          />
          {event.showRegisteredCount && event.status === "published" && !preview ? (
            <Suspense fallback={<span aria-hidden className="block h-5" />}>
              <RegisteredCount eventId={event.id} />
            </Suspense>
          ) : null}
          <div className="flex flex-col gap-2">
            <ShareSheet
              title={translation.title}
              nativeUrl={withShareSource(canonical, "native")}
              copyUrl={withShareSource(canonical, "copy")}
              targets={[
                { channel: "whatsapp", href: share.whatsapp, label: t("share.whatsappShort") },
                { channel: "telegram", href: share.telegram, label: t("share.telegram") },
                { channel: "facebook", href: share.facebook, label: t("share.facebook") },
                { channel: "x", href: share.x, label: t("share.x") },
                { channel: "email", href: share.email, label: t("share.email") },
              ]}
              labels={{
                button: t("share.button"),
                title: t("share.title"),
                copy: t("share.copy"),
                copied: t("share.copied"),
                close: t("share.close"),
              }}
              classes={{
                trigger: buttonVariants({ variant: "ghost", width: "full" }),
                target: secondary,
                copy: buttonVariants({ variant: "ghost", size: "md" }),
                close: cn(buttonVariants({ variant: "icon" }), "bg-muted"),
              }}
            />
            <div className="hidden lg:block">{shareRow(cn(secondary, "bg-muted"))}</div>
          </div>
        </Card>

        {cta.kind === "register" ? (
          <Card
            tone="primary"
            span="full"
            className="hidden flex-row items-center gap-4 lg:flex lg:rounded-xl lg:px-6 lg:py-5"
          >
            <Logo decorative size={52} />
            <p className="text-sm font-medium">{t("cardNote")}</p>
          </Card>
        ) : null}

        {seeded ? <div className="hidden lg:contents">{seededNotes(true)}</div> : null}

        {organizer ? (
          <Card span="full" className="gap-3 lg:gap-2.5 lg:rounded-xl lg:p-5.5">
            <CardTitle className="text-h3">{t("organizedBy")}</CardTitle>
            <div className="flex items-center gap-3">
              {organizer.logoPublicId ? (
                <CloudImage
                  family="logo"
                  publicId={organizer.logoPublicId}
                  alt=""
                  sizes="48px"
                  className="size-12 shrink-0 rounded-sm"
                />
              ) : (
                <span
                  aria-hidden
                  className="flex size-12 shrink-0 items-center justify-center rounded-sm bg-primary font-display text-lg font-extrabold text-brand-lime"
                >
                  {initialsOf({ firstName: null, lastName: null, name: organizer.name })}
                </span>
              )}
              <div className="flex min-w-0 flex-col gap-0.5">
                <Link
                  href={{ pathname: "/organizers/[slug]", params: { slug: organizer.slug } }}
                  className="font-display font-extrabold hover:underline"
                >
                  {organizer.name}
                </Link>
                {organizerWebsite ? (
                  <AnalyticsClicks>
                    <a
                      href={organizerWebsite}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-analytics="website:event"
                      className={cn(LINK, "inline-flex items-center gap-1 text-xs")}
                    >
                      {t("organizerWebsite")}
                      <span className="sr-only">{t("newTab")}</span>
                      <ExternalLinkIcon aria-hidden className="size-3.5 rtl:-scale-x-100" />
                    </a>
                  </AnalyticsClicks>
                ) : null}
              </div>
            </div>
            <Link
              href={{ pathname: "/organizers/[slug]", params: { slug: organizer.slug } }}
              className={cn(LINK, "text-small")}
            >
              {t("organizerPage")}
            </Link>
          </Card>
        ) : null}
      </aside>
    </article>
  );
}
