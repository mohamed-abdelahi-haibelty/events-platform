import {
  getRegistrationState,
  type RegistrationState,
} from "@/features/events/lib/registration-window";

import { missingProfileFields, type ProfileValues } from "./consent-fields";
import type { EventQuestion, ProfileField } from "./questions";

export type EligibilityInput = {
  event: Parameters<typeof getRegistrationState>[0];
  now: Date;
  profile: ProfileValues & { completedAt: Date | null };
  questions: readonly EventQuestion[];
};

type StateRefusal =
  "EVENT_CANCELLED" | "REGISTRATION_NOT_OPEN" | "REGISTRATION_CLOSED" | "EVENT_FULL" | "NOT_FOUND";

export type Eligibility =
  | { ok: true }
  | { ok: false; code: StateRefusal }
  | { ok: false; code: "PROFILE_INCOMPLETE"; missingFields: ProfileField[] };

/**
 * Why registration is refused in a state, or null when it is open. An event that does
 * not take registrations here (not public, or its button links elsewhere) answers
 * `NOT_FOUND`: there is no registration to make.
 */
function stateRefusal(state: RegistrationState): StateRefusal | null {
  switch (state) {
    case "open":
      return null;
    case "cancelled":
      return "EVENT_CANCELLED";
    case "not_open":
      return "REGISTRATION_NOT_OPEN";
    case "closed":
      return "REGISTRATION_CLOSED";
    case "full":
      return "EVENT_FULL";
    case "external":
    case "none":
      return "NOT_FOUND";
    default: {
      const unknown: never = state;
      throw new Error(`Unknown registration state ${String(unknown)}`);
    }
  }
}

/**
 * Whether this person may register for this event now: the event's registration state
 * first (no point completing a profile for a full event), then a completed profile
 * holding every profile field the event asks to share.
 */
export function decideEligibility({
  event,
  now,
  profile,
  questions,
}: EligibilityInput): Eligibility {
  const refusal = stateRefusal(getRegistrationState(event, now));
  if (refusal) return { ok: false, code: refusal };
  if (!profile.completedAt) return { ok: false, code: "PROFILE_INCOMPLETE", missingFields: [] };
  const missingFields = missingProfileFields(profile, questions);
  if (missingFields.length) return { ok: false, code: "PROFILE_INCOMPLETE", missingFields };
  return { ok: true };
}
