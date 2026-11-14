export type OrganizerStatus = "pending" | "approved" | "rejected" | "suspended";
/** Owners can resubmit; only administrators approve, reject, suspend or restore. */
export function canTransitionOrganizer(
  from: OrganizerStatus,
  to: OrganizerStatus,
  actor: "organizer" | "admin",
): boolean {
  if (actor === "organizer") return from === "rejected" && to === "pending";
  return (
    (from === "pending" && (to === "approved" || to === "rejected")) ||
    (from === "approved" && to === "suspended") ||
    (from === "suspended" && to === "approved")
  );
}
