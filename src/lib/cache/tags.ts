/**
 * Cache tags for `cacheTag` and their invalidation (`updateTag` / `revalidateTag`).
 * Build every tag through these helpers; never write a tag string anywhere else.
 */

/** Domains, event types and cities: one tag, since the three lists change together. */
export function taxonomyTag() {
  return "taxonomy";
}

export function eventTag(id: string) {
  return `event:${id}`;
}
export function eventSlugTag(slug: string) {
  return `event-slug:${slug}`;
}
/** The registered-count widget's short-lived entry (refreshed at most once a minute). */
export function eventCountTag(id: string) {
  return `event-count:${id}`;
}
export function eventsListTag() {
  return "events:list";
}
export function organizerTag(id: string) {
  return `organizer:${id}`;
}
export function organizerSlugTag(slug: string) {
  return `organizer-slug:${slug}`;
}

/** Public organizer index, including the sitemap. Approval/name edits invalidate it. */
export function organizersListTag() {
  return "organizers:list";
}

/** An event's participation report (aggregates, organizer only). Expired at most once a minute. */
export function reportTag(eventId: string) {
  return `report:${eventId}`;
}

/** The administrator overview's aggregates (no per-user data). Expired every five minutes. */
export function adminStatsTag() {
  return "admin:stats";
}

/**
 * One reader's personalised pages ("For you"). No shared cache entry carries it:
 * updating it only makes that reader's browser drop the pages it kept (prefetched or
 * visited), which `refresh()` alone leaves in place.
 */
export function readerTag(userId: string) {
  return `reader:${userId}`;
}
