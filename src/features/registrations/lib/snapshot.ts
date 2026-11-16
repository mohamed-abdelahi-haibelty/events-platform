import type { SharedProfile } from "@/db/schema/registrations";

import type { ProfileValues } from "./consent-fields";
import type { ConsentField } from "./questions";

export type SnapshotProfile = ProfileValues & {
  firstName: string | null;
  lastName: string | null;
};

const VALUE_OF: Record<ConsentField, keyof SnapshotProfile> = {
  first_name: "firstName",
  last_name: "lastName",
  email: "email",
  phone: "phone",
  city: "cityId",
  birth_date: "birthDate",
};

function valueOf(profile: SnapshotProfile, field: ConsentField): string {
  const value = profile[VALUE_OF[field]]?.trim();
  // Eligibility refuses incomplete profiles first; a gap here is a programming error.
  if (!value) throw new Error(`Profile has no value for the consented field ${field}`);
  return value;
}

/**
 * The `shared_profile` stored with a registration: first and last name always, then
 * exactly the fields of the consent list (`buildConsentFieldList`), from the profile as
 * it is now. It never changes afterwards (invariant 5).
 */
export function buildSharedProfile(
  profile: SnapshotProfile,
  consentFields: readonly ConsentField[],
): SharedProfile {
  const shared: SharedProfile = {
    first_name: valueOf(profile, "first_name"),
    last_name: valueOf(profile, "last_name"),
  };
  for (const field of consentFields) shared[field] = valueOf(profile, field);
  return shared;
}
