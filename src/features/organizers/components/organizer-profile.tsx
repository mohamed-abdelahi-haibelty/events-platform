import { ExternalLinkIcon, MailIcon, PhoneIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { EventCard } from "@/components/event-card";
import { CloudImage } from "@/components/media/cloud-image";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { listOrganizerEvents } from "@/features/events/queries";
import { initialsOf } from "@/features/profile/lib/initials";
import { listCities } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { getPublicOrganizerBySlug } from "../queries";
import { OrganizerWebsiteLink } from "./organizer-website-link";

type Organizer = NonNullable<Awaited<ReturnType<typeof getPublicOrganizerBySlug>>>;

function httpsUrl(value: string | null) {
  if (!value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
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
  const [upcoming, past, cities] = await Promise.all([
    listOrganizerEvents(organizer.id, false, locale),
    listOrganizerEvents(organizer.id, true, locale),
    listCities(true),
  ]);
  const cityName = (id: string | null) => {
    const city = cities.find((entry) => entry.id === id);
    return city ? localizedName(city, locale) : undefined;
  };
  const website = httpsUrl(organizer.websiteUrl);
  const secondary = cn(
    buttonVariants({ variant: "secondary" }),
    "flex-1 bg-muted lg:h-11 lg:flex-none lg:px-4",
  );

  return (
    <div className="flex flex-col gap-2.5 lg:gap-4">
      {/* Phones: an ink name tile, then a white tile with the description and contacts.
          Desktops: one ink tile (avatar | name, line and description | buttons): the
          two tiles become `contents` of this grid, so nothing is rendered twice. */}
      <div className="contents lg:grid lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:gap-x-6 lg:gap-y-2 lg:rounded-xl lg:bg-primary lg:p-8 lg:text-primary-foreground">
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
          <div className="flex min-w-0 flex-col gap-1 lg:col-start-2 lg:row-start-1 lg:self-end">
            <h1 className="font-display text-h1 font-extrabold break-words lg:text-title">
              {organizer.name}
            </h1>
            <p className="text-small font-semibold text-on-primary-muted lg:text-body lg:font-bold">
              {t("verified")}
            </p>
          </div>
        </Card>

        {organizer.description || website || organizer.contactEmail || organizer.contactPhone ? (
          <Card span="full" className="gap-3 lg:contents">
            {organizer.description ? (
              <p
                className="whitespace-pre-line lg:col-start-2 lg:row-start-2 lg:self-start lg:text-on-primary-muted"
                dir="auto"
              >
                {organizer.description}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2 lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:flex-nowrap lg:gap-2.5">
              {website ? (
                <OrganizerWebsiteLink href={website} className={cn(secondary, "lg:bg-card")}>
                  <ExternalLinkIcon aria-hidden className="rtl:-scale-x-100" />
                  {t("website")}
                </OrganizerWebsiteLink>
              ) : null}
              {organizer.contactEmail ? (
                <a
                  href={`mailto:${organizer.contactEmail}`}
                  className={cn(secondary, "lg:bg-brand-lime")}
                >
                  <MailIcon aria-hidden />
                  {t("contact")}
                </a>
              ) : organizer.contactPhone ? (
                <a
                  href={`tel:${organizer.contactPhone}`}
                  className={cn(secondary, "lg:bg-brand-lime")}
                >
                  <PhoneIcon aria-hidden />
                  {t("call")}
                </a>
              ) : null}
            </div>
          </Card>
        ) : null}
      </div>

      <section aria-labelledby="organizer-upcoming" className="flex flex-col gap-2.5">
        <h2 id="organizer-upcoming" className="font-display text-h2 font-extrabold">
          {t("upcoming")}
        </h2>
        {upcoming.length ? (
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
            {upcoming.map((event, index) => {
              const format = getAppFormatter({ locale, timeZone: event.timezone });
              const city = cityName(event.cityId);
              const price =
                event.entryType === "free"
                  ? tCard("free")
                  : event.priceText?.trim() || tCard("paid");
              return (
                <li key={event.id}>
                  <EventCard
                    variant="listing"
                    href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
                    title={event.title}
                    titleLocale={event.titleLocale}
                    tone="default"
                    day={format.dateTime(event.startsAt, "eventDayNumber")}
                    month={format.dateTime(event.startsAt, "eventMonthShort")}
                    dateLabel={format.dateTime(event.startsAt, "eventCardDate")}
                    tags={event.status === "cancelled" ? [t("cancelled"), price] : [price]}
                    cover={
                      event.coverPublicId ? (
                        <CloudImage
                          family="cover"
                          publicId={event.coverPublicId}
                          alt=""
                          sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw"
                          priority={index === 0 && !organizer.logoPublicId}
                          className="size-full"
                        />
                      ) : (
                        <span aria-hidden className="block size-full bg-muted" />
                      )
                    }
                    {...(city ? { city } : {})}
                    // Compact on desktop, except a cancelled event: its tag must stay visible.
                    {...(event.status === "cancelled" ? {} : { desktopLayout: "bottom" as const })}
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState message={t("noUpcoming")} />
        )}
      </section>

      {past.length ? (
        <section aria-labelledby="organizer-past" className="flex flex-col gap-2.5">
          <h2 id="organizer-past" className="font-display text-h2 font-extrabold">
            {t("past")}
          </h2>
          <Card span="full" padding="none" className="px-4">
            <ul className="divide-y divide-border">
              {past.map((event) => {
                const format = getAppFormatter({ locale, timeZone: event.timezone });
                return (
                  <li key={event.id}>
                    <Link
                      href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
                      className="flex min-h-12 items-center justify-between gap-3 py-3 text-sm font-semibold hover:underline"
                    >
                      <span className="min-w-0">{event.title}</span>
                      <span className="shrink-0 text-xs font-medium text-muted-foreground">
                        {format.dateTime(event.startsAt, "eventCardDate")}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
