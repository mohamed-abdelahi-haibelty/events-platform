import { REGISTRATION } from "@/lib/config";

import { missingProfileFields } from "./consent-fields";
import type { EventQuestion, ProfileField } from "./questions";

/** The profile fields a participant fills in (email comes from the account). */
export const PROFILE_FORM_FIELDS = [
  "firstName",
  "lastName",
  "birthDate",
  "phone",
  "cityId",
] as const;
export type ProfileFormField = (typeof PROFILE_FORM_FIELDS)[number];

export type ScreenProfile = Record<ProfileFormField, string | null> & {
  email: string;
  profileCompletedAt: Date | null;
};

const FORM_FIELD_OF: Record<ProfileField, ProfileFormField | null> = {
  // Every account has an email address.
  email: null,
  phone: "phone",
  city: "cityId",
  birth_date: "birthDate",
};

/** What the registration page shows a signed-in person. */
export type RegistrationScreen =
  | { kind: "registered" }
  | { kind: "confirmation" }
  | { kind: "unavailable" }
  | { kind: "profile"; missing: ProfileFormField[] }
  | { kind: "form" };

/**
 * The registration page's screen: a registration made moments ago keeps its
 * confirmation (the page re-renders right after the submit); an older one goes to
 * the card; an event
 * not open for registration shows its state; a profile that was never completed, or
 * lacks a field the event asks to share, is completed first (only its empty fields);
 * otherwise the registration form.
 */
export function registrationScreen({
  registered,
  open,
  profile,
  questions,
  now,
}: {
  /** The person's confirmed registration for the event, if any. */
  registered: { at: Date } | null;
  open: boolean;
  profile: ScreenProfile | null;
  questions: readonly EventQuestion[];
  now: Date;
}): RegistrationScreen {
  if (registered) {
    const age = now.getTime() - registered.at.getTime();
    return age < REGISTRATION.confirmationMinutes * 60_000
      ? { kind: "confirmation" }
      : { kind: "registered" };
  }
  if (!open) return { kind: "unavailable" };
  if (!profile) return { kind: "profile", missing: [...PROFILE_FORM_FIELDS] };
  const empty = PROFILE_FORM_FIELDS.filter((field) => !profile[field]?.trim());
  if (!profile.profileCompletedAt)
    return { kind: "profile", missing: empty.length ? empty : [...PROFILE_FORM_FIELDS] };
  const requested = missingProfileFields(
    {
      email: profile.email,
      phone: profile.phone,
      cityId: profile.cityId,
      birthDate: profile.birthDate,
    },
    questions,
  ).flatMap((field) => FORM_FIELD_OF[field] ?? []);
  return requested.length ? { kind: "profile", missing: requested } : { kind: "form" };
}
