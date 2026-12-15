import type { Locale } from "@/lib/config";
import { cn } from "@/lib/utils";

import type { EventListItem } from "../queries";
import { CardClickTracker } from "./card-click-tracker";
import { EventListCard, type TaxonomyNameMaps } from "./event-list-card";

type Props = {
  title: string;
  events: readonly EventListItem[];
  locale: Locale;
  now: Date;
  names: TaxonomyNameMaps;
  className?: string;
};

/** A few events offered where the page has no result of its own, so it never dead-ends. */
export function SuggestedEvents({ title, events, locale, now, names, className }: Props) {
  if (events.length === 0) return null;
  return (
    <CardClickTracker source="calendar" className={cn("flex flex-col gap-3", className)}>
      <h2 className="font-display text-h2">{title}</h2>
      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-4">
        {events.map((event, index) => (
          <li key={event.id} data-card-position={index}>
            <EventListCard
              event={event}
              locale={locale}
              now={now}
              names={names}
              desktopLayout="bottom"
              phoneCompact
            />
          </li>
        ))}
      </ul>
    </CardClickTracker>
  );
}
