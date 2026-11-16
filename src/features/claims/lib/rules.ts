type OrganizerStatus = "pending" | "approved" | "rejected" | "suspended";
type EventStatus = "draft" | "submitted" | "published" | "rejected" | "cancelled" | "archived";

/**
 * Why a claim cannot be sent, or `null` when it can. Only a published event added by
 * the platform (no organizer yet) is claimable. The claimant needs an organizer record:
 * an approved one, or a pending application (the claim then waits for its approval).
 */
export function claimRefusal(input: {
  event: { status: EventStatus; organizerId: string | null } | null;
  organizerStatus: OrganizerStatus | null;
  hasPendingClaim: boolean;
}) {
  const { event, organizerStatus } = input;
  if (!event || event.status !== "published" || event.organizerId !== null)
    return "EVENT_NOT_CLAIMABLE" as const;
  if (organizerStatus === null || organizerStatus === "rejected")
    return "ORGANIZER_REQUIRED" as const;
  if (organizerStatus === "suspended") return "ORGANIZER_NOT_APPROVED" as const;
  if (input.hasPendingClaim) return "CLAIM_PENDING" as const;
  return null;
}

/**
 * Why an administrator cannot approve a claim now, or `null`. Management transfers
 * only to an approved organizer, and only while the event has none.
 */
export function approvalRefusal(input: {
  claimStatus: "pending" | "approved" | "rejected";
  eventOrganizerId: string | null;
  organizerStatus: OrganizerStatus;
}) {
  if (input.claimStatus !== "pending") return "INVALID_TRANSITION" as const;
  if (input.eventOrganizerId !== null) return "EVENT_NOT_CLAIMABLE" as const;
  if (input.organizerStatus !== "approved") return "ORGANIZER_NOT_APPROVED" as const;
  return null;
}
