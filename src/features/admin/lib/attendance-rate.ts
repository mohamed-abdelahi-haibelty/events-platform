export type EventAttendance = {
  /** Confirmed registrations checked in at least once (duplicates are not counted). */
  present: number;
  confirmed: number;
};

/**
 * Average attendance rate of ended events: the mean of each event's present ÷ confirmed,
 * so a large event does not outweigh the others. Events that recorded no attendance, or
 * had no confirmed registration, are left out; `rate` is null when none is left.
 */
export function averageAttendanceRate(events: readonly EventAttendance[]): {
  rate: number | null;
  events: number;
} {
  const rates = events
    .filter((event) => event.present > 0 && event.confirmed > 0)
    .map((event) => Math.min(event.present / event.confirmed, 1));
  if (rates.length === 0) return { rate: null, events: 0 };
  const sum = rates.reduce((total, rate) => total + rate, 0);
  return { rate: Math.round((sum / rates.length) * 10_000) / 10_000, events: rates.length };
}
