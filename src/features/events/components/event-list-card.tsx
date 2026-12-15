import { getTranslations } from "next-intl/server";

import { EventCard } from "@/components/event-card";
import { CloudImage } from "@/components/media/cloud-image";
import type { Locale } from "@/lib/config";

import { getRegistrationState, type RegistrationState } from "../lib/registration-window";
import { whenLabels } from "../lib/when-labels";
import type { EventListItem } from "../queries";

export type TaxonomyNameMaps = {
  types: ReadonlyMap<string, string>;
  cities: ReadonlyMap<string, string>;
};

type Props = {
  event: EventListItem;
  locale: Locale;
  /** Request time, for the registration hint. Never read inside a cached function. */
  now: Date;
  names: TaxonomyNameMaps;
  /** The page's LCP image. */
  priority?: boolean;
  /** The home grid's desktop presentation (see `EventCard`). */
  desktopLayout?: "featured" | "side" | "bottom";
  /** On phones, a short row instead of a full card (lists of many events). */
  phoneCompact?: boolean;
  /** Why the event is suggested to this reader. */
  reason?: string | undefined;
  className?: string;
};

/** An event of the calendar or the home page, in the event's own time zone. */
export async function EventListCard({
  event,
  locale,
  now,
  names,
  priority = false,
  desktopLayout,
  phoneCompact = false,
  reason,
  className,
}: Props) {
  const t = await getTranslations("eventCard");
  const when = whenLabels(event, {
    locale,
    now,
    ongoing: {
      untilDay: (day) => t("ongoingUntilDay", { day }),
      untilTime: (time) => t("ongoingUntilTime", { time }),
    },
  });
  const state = getRegistrationState(event, now);
  const type = event.eventTypeId ? names.types.get(event.eventTypeId) : undefined;
  const city = event.cityId ? names.cities.get(event.cityId) : undefined;
  const priceText = event.priceText?.trim();
  const price = event.entryType === "free" ? t("free") : priceText ? priceText : t("paid");
  // Only what is out of the ordinary: open registration is the rule, and everything is
  // closed once the event is over. Literal keys (the catalogue check reads them).
  const hints: Record<RegistrationState, string | undefined> = {
    open: undefined,
    not_open: t("registration.notOpen"),
    full: t("registration.full"),
    closed: now > event.endsAt ? undefined : t("registration.closed"),
    external: t("registration.external"),
    cancelled: undefined,
    none: undefined,
  };
  const stateLabel = hints[state];
  const tags = [type, price].filter((tag): tag is string => Boolean(tag));
  const venueLine = [event.venueName?.trim(), city].filter(Boolean).join(" · ");
  return (
    <EventCard
      variant="listing"
      href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
      title={event.title}
      titleLocale={event.titleLocale}
      tone={when.ongoing ? "lime" : "default"}
      day={when.day}
      month={when.month}
      dateLabel={when.full}
      whenLabel={when.beside}
      whenAloneLabel={when.alone}
      phoneCompact={phoneCompact}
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
                : `(min-width: 1280px) 460px, (min-width: 640px) 50vw, ${phoneCompact ? "104px" : "100vw"}`
            }
            priority={priority}
            className="size-full"
          />
        ) : (
          <span aria-hidden className="block size-full bg-muted" />
        )
      }
      {...(desktopLayout ? { desktopLayout } : {})}
      {...(desktopLayout === "featured"
        ? { featuredLabel: when.ongoing ? t("ongoingNow") : t("featured") }
        : {})}
      {...(desktopLayout === "featured" && venueLine ? { venueLine } : {})}
      {...(stateLabel ? { stateLabel } : {})}
      {...(reason ? { reason } : {})}
      {...(className ? { className } : {})}
      {...(event.summary ? { summary: event.summary } : {})}
      {...(city ? { city } : {})}
      {...(event.seekingSponsors ? { sponsorLabel: t("sponsors") } : {})}
    />
  );
}
