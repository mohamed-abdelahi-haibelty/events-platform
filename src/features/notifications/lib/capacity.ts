export type CapacityThreshold = 80 | 100;

/** Crossing a threshold after a cancellation never repeats an event's notice. */
export function crossedCapacityThresholds(
  capacity: number | null,
  previous: number,
  current: number,
  notified: readonly CapacityThreshold[],
): CapacityThreshold[] {
  if (capacity === null || capacity <= 0) return [];
  return ([80, 100] as const).filter((threshold) => {
    const places = Math.ceil((capacity * threshold) / 100);
    return !notified.includes(threshold) && previous < places && current >= places;
  });
}
