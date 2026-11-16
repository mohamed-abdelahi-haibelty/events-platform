/** Places left are announced once fewer than this share of the capacity remains. */
export const PLACES_LEFT_SHARE = 0.1;

/**
 * The number of places left to announce ("12 places left"), or null: no capacity, no
 * place left (the event is full), or still plenty (at least 10 % of the capacity).
 */
export function placesLeftHint(capacity: number | null, registered: number): number | null {
  if (capacity === null) return null;
  const left = capacity - registered;
  return left > 0 && left < capacity * PLACES_LEFT_SHARE ? left : null;
}
