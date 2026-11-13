/**
 * Cache tags for `cacheTag` and their invalidation (`updateTag` / `revalidateTag`).
 * Build every tag through these helpers; never write a tag string anywhere else.
 */

/** Domains, event types and cities: one tag, since the three lists change together. */
export function taxonomyTag() {
  return "taxonomy";
}
