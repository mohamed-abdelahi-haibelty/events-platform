/**
 * The list position whose cover is the page's LCP image: the first event that has a
 * cover. A card without a cover renders a plain block, so prioritizing position 0 would
 * leave the first visible image lazy. -1 when no event has a cover.
 */
export function lcpCoverIndex(events: readonly { coverPublicId: string | null }[]): number {
  return events.findIndex((event) => Boolean(event.coverPublicId));
}
