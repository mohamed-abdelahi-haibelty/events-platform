import { getTranslations } from "next-intl/server";

import { EventCard } from "@/components/event-card";
import { CloudImage } from "@/components/media/cloud-image";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

import { getRegistrationState, type RegistrationState } from "../lib/registration-window";
import type { EventListItem } from "../queries";

export type TaxonomyNameMaps = {
  types: ReadonlyMap<string, string>;
  cities: ReadonlyMap<string, string>;
};

const TONES = ["sky", "lime", "peach", "default"] as const;

/** Grids rotate sky → lime → peach → white, as in the design. */
export function toneAt(index: number) {
  return TONES[index % TONES.length] ?? "default";
}

type Props = {
  event: EventListItem;
  locale: Locale;
  /** Request time, for the registration hint. Never read inside a cached function. */
  now: Date;
  names: TaxonomyNameMaps;
  tone: (typeof TONES)[number];
  /** The page's LCP image. */
  priority?: boolean;
  /** The home grid's desktop presentation (see `EventCard`). */
  desktopLayout?: "featured" | "side" | "bottom";
  className?: string;
};

/** An event of the calendar or the home page, in the event's own time zone. */
export async function EventListCard({
  event,
  locale,
  now,
  names,
  tone,
  priority = false,
  desktopLayout,
  className,
}: Props) {
  const t = await getTranslations("eventCard");
  const format = getAppFormatter({ locale, timeZone: event.timezone });
  const state = getRegistrationState(event, now);
  const type = event.eventTypeId ? names.types.get(event.eventTypeId) : undefined;
  const city = event.cityId ? names.cities.get(event.cityId) : undefined;
  const priceText = event.priceText?.trim();
  const price = event.entryType === "free" ? t("free") : priceText ? priceText : t("paid");
  // Literal keys, one per state (the catalogue check reads them).
  const hints: Record<RegistrationState, string | undefined> = {
    open: t("registration.open"),
    not_open: t("registration.notOpen"),
    full: t("registration.full"),
    closed: t("registration.closed"),
    external: t("registration.external"),
    cancelled: undefined,
    none: undefined,
  };
  const hint = hints[state];
  const tags = [type, price, hint].filter((tag): tag is string => Boolean(tag));
  const venueLine = [event.venueName?.trim(), city].filter(Boolean).join(" · ");
  return (
    <EventCard
      variant="listing"
      href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
      title={event.title}
      titleLocale={event.titleLocale}
      tone={tone}
      day={format.dateTime(event.startsAt, "eventDayNumber")}
      month={format.dateTime(event.startsAt, "eventMonthShort")}
      dateLabel={format.dateTime(event.startsAt, "eventCardDate")}
      tags={tags}
      cover={
        event.coverPublicId ? (
          <CloudImage
            family="cover"
            publicId={event.coverPublicId}
            alt=""
            sizes={
              desktopLayout === "featured"
                ? "(min-width: 1280px) 800px, 100vw"
                : "(min-width: 1280px) 460px, (min-width: 640px) 50vw, 100vw"
            }
            priority={priority}
            className="size-full"
          />
        ) : (
          <span aria-hidden className="block size-full bg-muted" />
        )
      }
      {...(desktopLayout ? { desktopLayout } : {})}
      {...(desktopLayout === "featured" ? { featuredLabel: t("featured") } : {})}
      {...(desktopLayout === "featured" && venueLine ? { venueLine } : {})}
      {...(className ? { className } : {})}
      {...(event.summary ? { summary: event.summary } : {})}
      {...(city ? { city } : {})}
      {...(event.seekingSponsors ? { sponsorLabel: t("sponsors") } : {})}
    />
  );
}
