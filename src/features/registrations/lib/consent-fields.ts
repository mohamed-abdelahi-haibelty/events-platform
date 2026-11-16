import {
  NAME_FIELDS,
  PROFILE_FIELDS,
  type ConsentField,
  type EventQuestion,
  type ProfileField,
} from "./questions";

function requestedFields(questions: readonly EventQuestion[]): Set<ProfileField> {
  return new Set(
    questions.flatMap((question) => (question.kind === "profile" ? [question.profileField] : [])),
  );
}

/**
 * The fields shared with the organizer on registration, in order: first and last name
 * always, then the profile fields the event asks for. The single source of the consent
 * screen and of the registration snapshot.
 */
export function buildConsentFieldList(questions: readonly EventQuestion[]): ConsentField[] {
  const requested = requestedFields(questions);
  return [...NAME_FIELDS, ...PROFILE_FIELDS.filter((field) => requested.has(field))];
}

/** The profile values the requested fields are read from. */
export type ProfileValues = {
  email: string | null;
  phone: string | null;
  cityId: string | null;
  birthDate: string | null;
};

const VALUE_OF: Record<ProfileField, keyof ProfileValues> = {
  email: "email",
  phone: "phone",
  city: "cityId",
  birth_date: "birthDate",
};

/**
 * Requested profile fields that the profile does not hold yet. The participant
 * completes them in the profile; they are never asked as event answers.
 */
export function missingProfileFields(
  profile: ProfileValues,
  questions: readonly EventQuestion[],
): ProfileField[] {
  const requested = requestedFields(questions);
  return PROFILE_FIELDS.filter(
    (field) => requested.has(field) && !profile[VALUE_OF[field]]?.trim(),
  );
}
