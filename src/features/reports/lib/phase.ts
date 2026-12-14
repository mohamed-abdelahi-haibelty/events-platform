/** Where the event stands when the report is read, so its figures can be read right. */
export type ReportPhase = "upcoming" | "live" | "ended" | "cancelled";

/**
 * Before the start, from the start to the end (both included), after the end; a
 * cancelled event stays cancelled whatever the time.
 */
export function reportPhase(
  event: { status: string; startsAt: Date; endsAt: Date },
  now: Date,
): ReportPhase {
  if (event.status === "cancelled") return "cancelled";
  if (now < event.startsAt) return "upcoming";
  if (now <= event.endsAt) return "live";
  return "ended";
}
