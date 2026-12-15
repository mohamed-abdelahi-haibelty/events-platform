import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { HandshakeIcon } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { lcpCoverIndex } from "../lib/lcp-cover";
import type { EventListItem } from "../queries";
import { CardClickTracker } from "./card-click-tracker";
import { EventListCard, type TaxonomyNameMaps } from "./event-list-card";

/** Id of the first card added by "Load more", so its link can land on it. */
export const NEXT_EVENTS_ANCHOR = "next-events";

type Props = {
  events: readonly EventListItem[];
  /** Index of the first card added by "Load more", if any. */
  firstNewIndex?: number;
  locale: Locale;
  now: Date;
  names: TaxonomyNameMaps;
  source: "calendar" | "for_you";
  label: string;
  /** Show the label above the list (a page with several lists). */
  labelVisible?: boolean;
  /** Where this list starts when the page shows another one before it. */
  startIndex?: number;
  /** Why an event is suggested, under its card. */
  reason?: (event: EventListItem) => string | undefined;
  /** The "seeking sponsors" filter is on: each card also links to its sponsor form. */
  sponsorContact?: { label: string } | undefined;
  /** Cards per row from `lg`: 2 beside the calendar's filters, 3 on full-width pages. */
  desktopColumns?: 2 | 3;
};

type MonthGroup = {
  key: string;
  heading: string;
  items: { event: EventListItem; index: number }[];
};

/** Consecutive events by month of their local start; the list is already in order. */
function groupByMonth(events: readonly EventListItem[], locale: Locale): MonthGroup[] {
  const groups: MonthGroup[] = [];
  events.forEach((event, index) => {
    const key = format(new TZDate(event.startsAt, event.timezone), "yyyy-MM");
    const last = groups.at(-1);
    if (last?.key === key) {
      last.items.push({ event, index });
      return;
    }
    const heading = getAppFormatter({ locale, timeZone: event.timezone }).dateTime(
      event.startsAt,
      "eventMonthYear",
    );
    groups.push({ key, heading, items: [{ event, index }] });
  });
  return groups;
}

/** Calendar results grouped by month, as a grid of cards. */
export function EventList({
  events,
  firstNewIndex,
  locale,
  now,
  names,
  source,
  label,
  labelVisible = false,
  startIndex = 0,
  reason,
  sponsorContact,
  desktopColumns = 2,
}: Props) {
  // Only the page's first list can hold its largest image.
  const coverIndex = startIndex === 0 ? lcpCoverIndex(events) : -1;
  return (
    <CardClickTracker source={source} className="flex flex-col gap-6">
      <h2 className={labelVisible ? "font-display text-h1" : "sr-only"}>{label}</h2>
      {groupByMonth(events, locale).map((group) => (
        <section key={group.key} aria-labelledby={`month-${startIndex}-${group.key}`}>
          <h3
            id={`month-${startIndex}-${group.key}`}
            className="mb-2.5 font-display text-h2 first-letter:uppercase"
          >
            {group.heading}
          </h3>
          <ul
            className={cn(
              "grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:gap-4",
              desktopColumns === 3 && "lg:grid-cols-3",
            )}
          >
            {group.items.map(({ event, index }) => (
              <li
                key={event.id}
                data-card-position={startIndex + index}
                {...(index === firstNewIndex ? { id: NEXT_EVENTS_ANCHOR, tabIndex: -1 } : {})}
                className="flex scroll-mt-4 flex-col gap-1.5 outline-none"
              >
                <EventListCard
                  event={event}
                  locale={locale}
                  now={now}
                  names={names}
                  priority={index === coverIndex}
                  desktopLayout="bottom"
                  phoneCompact={startIndex + index > 0}
                  {...(reason ? { reason: reason(event) } : {})}
                  {...(sponsorContact ? { className: "flex-1" } : {})}
                />
                {sponsorContact && event.seekingSponsors ? (
                  <Link
                    href={{ pathname: "/events/[slug]/sponsor", params: { slug: event.slug } }}
                    className={buttonVariants({ variant: "secondary", width: "full" })}
                  >
                    <HandshakeIcon aria-hidden />
                    {sponsorContact.label}
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </CardClickTracker>
  );
}
