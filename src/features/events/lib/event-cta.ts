import { getRegistrationState } from "./registration-window";

type RegistrationInput = Parameters<typeof getRegistrationState>[0];

export type CtaEvent = RegistrationInput & {
  ctaUrl: string | null;
  /** The organizer's public contact, for the "contact" mode. */
  contact: { email: string | null; phone: string | null };
};

/** What the event page's action region shows. Dates are instants; the page formats them. */
export type EventCta =
  | { kind: "register"; closesAt: Date }
  | { kind: "not_open"; opensAt: Date }
  | { kind: "closed"; closedAt: Date }
  | { kind: "full" }
  | { kind: "external"; url: string }
  | { kind: "contact"; email: string | null; phone: string | null }
  | { kind: "past" }
  | { kind: "cancelled" }
  | { kind: "none" };

type Contact = { contactEmail: string | null; contactPhone: string | null };

/** The "contact" button's contact: the event's own (an administrator's) wins, else the organizer's. */
export function ctaContact(event: Contact, organizer: Contact | null): CtaEvent["contact"] {
  return event.contactEmail || event.contactPhone
    ? { email: event.contactEmail, phone: event.contactPhone }
    : { email: organizer?.contactEmail ?? null, phone: organizer?.contactPhone ?? null };
}

function httpsUrl(value: string | null) {
  if (!value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

/**
 * The event page's call to action, from the registration state and the CTA mode.
 * Cancelled wins over everything, then "ended"; registration states apply to the
 * register mode only.
 */
export function getEventCta(event: CtaEvent, now: Date): EventCta {
  if (event.status === "cancelled") return { kind: "cancelled" };
  if (event.status !== "published") return { kind: "none" };
  if (now > event.endsAt) return { kind: "past" };
  const state = getRegistrationState(event, now);
  switch (state) {
    case "open":
      return { kind: "register", closesAt: event.registrationClosesAt ?? event.startsAt };
    case "not_open":
      return event.registrationOpensAt
        ? { kind: "not_open", opensAt: event.registrationOpensAt }
        : { kind: "none" };
    case "closed":
      return { kind: "closed", closedAt: event.registrationClosesAt ?? event.startsAt };
    case "full":
      return { kind: "full" };
    case "external": {
      const url = httpsUrl(event.ctaUrl);
      return url ? { kind: "external", url } : { kind: "none" };
    }
    case "cancelled":
      return { kind: "cancelled" };
    case "none": {
      const { email, phone } = event.contact;
      return event.ctaMode === "contact" && (email || phone)
        ? { kind: "contact", email, phone }
        : { kind: "none" };
    }
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}
