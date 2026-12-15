import { UPCOMING_QUERY } from "./lib/calendar-filters";
import { pickSimilar } from "./lib/similar-events";
import { listPublishedEvents, type EventListItem } from "./queries";
import type { Locale } from "@/lib/config";

/** How many other events an event that cannot be joined offers. */
const SIMILAR_COUNT = 3;

/** Upcoming events close to this one, from the same cached lists as the calendar. */
export async function findSimilarEvents(
  event: { id: string; domainId: string | null; cityId: string | null },
  locale: Locale,
): Promise<EventListItem[]> {
  const [sameDomain, soonest] = await Promise.all([
    event.domainId
      ? listPublishedEvents({ ...UPCOMING_QUERY, domainIds: [event.domainId] }, null, locale)
      : null,
    listPublishedEvents(UPCOMING_QUERY, null, locale),
  ]);
  return pickSimilar(event, [...(sameDomain?.items ?? []), ...soonest.items], SIMILAR_COUNT);
}
