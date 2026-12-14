/**
 * The busiest point of a series (the earliest on a tie), worth naming next to its
 * chart; none when there is nothing to compare or nothing was counted.
 */
export function peakOf<T extends { value: number }>(points: readonly T[]): T | null {
  if (points.length < 2) return null;
  let peak: T | null = null;
  for (const point of points)
    if (point.value > 0 && (!peak || point.value > peak.value)) peak = point;
  return peak;
}
