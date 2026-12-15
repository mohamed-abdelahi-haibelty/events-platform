type Candidate = { id: string; domainId: string | null; cityId: string | null };

/**
 * The events closest to one that cannot be joined, from upcoming lists ordered by date:
 * same domain in the same city, then same domain, then same city, then the soonest.
 */
export function pickSimilar<T extends Candidate>(
  event: Candidate,
  candidates: readonly T[],
  count: number,
): T[] {
  const distance = (other: Candidate) =>
    (event.domainId !== null && other.domainId === event.domainId ? 0 : 2) +
    (event.cityId !== null && other.cityId === event.cityId ? 0 : 1);
  const seen = new Set([event.id]);
  return candidates
    .filter(({ id }) => !seen.has(id) && Boolean(seen.add(id)))
    .map((candidate, order) => ({ candidate, order }))
    .sort((a, b) => distance(a.candidate) - distance(b.candidate) || a.order - b.order)
    .slice(0, count)
    .map(({ candidate }) => candidate);
}
