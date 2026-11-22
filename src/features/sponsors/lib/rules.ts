type EventStatus = "draft" | "submitted" | "rejected" | "published" | "cancelled" | "archived";
type OrganizerStatus = "pending" | "approved" | "rejected" | "suspended";

/**
 * Only an event visitors can see and that says it seeks sponsors takes inquiries: a
 * published event, added by the platform or belonging to an approved organizer.
 */
export function acceptsSponsorInquiries(event: {
  status: EventStatus;
  seekingSponsors: boolean;
  organizerId: string | null;
  organizerStatus: OrganizerStatus | null;
}) {
  if (event.status !== "published" || !event.seekingSponsors) return false;
  return event.organizerId === null || event.organizerStatus === "approved";
}

const present = (value: string | null) => (value?.trim() ? value.trim() : null);

/**
 * Who receives an inquiry. An organizer's event: the event's sponsor contact, else the
 * organizer's public contact, else the owner's account. An event added by the platform
 * (no organizer): the agency contact (open question 12's default).
 */
export function inquiryRecipient(contacts: {
  organizerId: string | null;
  sponsorContactEmail: string | null;
  organizerContactEmail: string | null;
  ownerEmail: string | null;
  agencyEmail: string | null;
}) {
  if (contacts.organizerId === null) return present(contacts.agencyEmail);
  return (
    present(contacts.sponsorContactEmail) ??
    present(contacts.organizerContactEmail) ??
    present(contacts.ownerEmail)
  );
}
