import { updateTag } from "next/cache";

import { eventSlugTag, eventsListTag, eventTag } from "./tags";

/**
 * A public event changed (edited, cancelled): its page, its address and every list that
 * shows it (calendar, landings, organizer page, sitemap). Call it from the Server Action
 * that committed the change.
 */
export function invalidatePublicEvent(event: { id: string; slug: string }) {
  updateTag(eventTag(event.id));
  updateTag(eventSlugTag(event.slug));
  updateTag(eventsListTag());
}
