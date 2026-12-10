/**
 * The headline of a pending organizer request: "sent" just after sending it (or
 * resending it), "reviewing" when the person comes back later, so a request waiting
 * for days does not keep saying it was just sent.
 */
export function pendingHeadline(
  submittedAt: Date,
  now: Date,
  sentMinutes: number,
): "sent" | "reviewing" {
  return now.getTime() - submittedAt.getTime() < sentMinutes * 60_000 ? "sent" : "reviewing";
}
