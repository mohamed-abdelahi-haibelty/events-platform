import type { SharedProfile } from "@/db/schema/registrations";

/** Domain of erased accounts' addresses: `.invalid` is reserved and never delivers. */
const TOMBSTONE_DOMAIN = "erased.invalid";

/** The address an erased account keeps: unique, recognisable, undeliverable. */
export function tombstoneEmail(userId: string): string {
  return `deleted-${userId}@${TOMBSTONE_DOMAIN}`;
}

export function isTombstoneEmail(email: string): boolean {
  return email.endsWith(`@${TOMBSTONE_DOMAIN}`);
}

/**
 * A snapshot without identity: names emptied, contact and birth date removed. The city
 * stays, so the organizer's breakdown by city does not change.
 */
export function anonymiseSnapshot(profile: SharedProfile): SharedProfile {
  return {
    first_name: "",
    last_name: "",
    ...(profile.city ? { city: profile.city } : {}),
  };
}

const IDENTITY_FIELDS = ["first_name", "last_name", "email", "phone", "birth_date"] as const;

function hasIdentity(profile: SharedProfile): boolean {
  return IDENTITY_FIELDS.some((field) => Boolean(profile[field]));
}

export type ErasureInput = {
  userId: string;
  /** The account's current address (a tombstone once erased). */
  email: string;
  registrations: {
    id: string;
    status: "confirmed" | "cancelled";
    eventEndsAt: Date;
    /** Present on at least one day (a check-in that was not removed). */
    checkedIn: boolean;
    sharedProfile: SharedProfile;
  }[];
  interestCount: number;
  ownedOrganizers: { id: string; upcomingEvents: number }[];
};

/** What the per-account tables lose; the executor applies each one. */
const DELETED = [
  "sessions",
  "auth_accounts",
  "verifications",
  "interests",
  "notifications",
  "push_subscriptions",
  "notification_preferences",
  "queued_email",
] as const;

/** User columns emptied (the email becomes the tombstone). */
const REMOVED_USER_FIELDS = [
  "name",
  "email",
  "first_name",
  "last_name",
  "birth_date",
  "phone",
  "city",
  "image",
] as const;

export type ErasurePlan = {
  /** The account was erased before: no email to send, nothing new to anonymise. */
  alreadyErased: boolean;
  /** An organizer of this account has upcoming events: an administrator handles it. */
  manualReview: boolean;
  user: { id: string; email: string; removed: typeof REMOVED_USER_FIELDS };
  delete: typeof DELETED;
  interestCount: number;
  /** Registrations to cancel (event not over, person not present): places released. */
  cancel: string[];
  /** Snapshots rewritten without identity (every registration still holding some). */
  anonymiseSnapshots: { id: string; sharedProfile: SharedProfile }[];
  keep: {
    /** Registrations that stay for the organizer's counts (without identity). */
    registrations: string[];
    /** Registrations whose check-ins stay (attendance totals unchanged). */
    checkInsOf: string[];
    /** Organizers stay with their owner reference (the tombstone id). */
    organizers: string[];
    /** Audit rows keep the account id as actor or entity. */
    auditActorId: string;
  };
};

/**
 * Exactly what erasing an account does (security-privacy.md, rule 7): the user row is
 * anonymised behind its id, interests and sessions are deleted, registrations of events
 * not over are cancelled, every snapshot loses its identity fields, and counts,
 * check-ins and audit references stay as ids.
 */
export function planAccountErasure(data: ErasureInput, now: Date): ErasurePlan {
  const time = now.getTime();
  const cancel: string[] = [];
  const kept: string[] = [];
  for (const registration of data.registrations) {
    const notOver = registration.eventEndsAt.getTime() > time;
    if (registration.status === "confirmed" && notOver && !registration.checkedIn)
      cancel.push(registration.id);
    else kept.push(registration.id);
  }
  return {
    alreadyErased: isTombstoneEmail(data.email),
    manualReview: data.ownedOrganizers.some((organizer) => organizer.upcomingEvents > 0),
    user: { id: data.userId, email: tombstoneEmail(data.userId), removed: REMOVED_USER_FIELDS },
    delete: DELETED,
    interestCount: data.interestCount,
    cancel,
    anonymiseSnapshots: data.registrations
      .filter((registration) => hasIdentity(registration.sharedProfile))
      .map((registration) => ({
        id: registration.id,
        sharedProfile: anonymiseSnapshot(registration.sharedProfile),
      })),
    keep: {
      registrations: kept,
      checkInsOf: data.registrations
        .filter((registration) => registration.checkedIn)
        .map((registration) => registration.id),
      organizers: data.ownedOrganizers.map((organizer) => organizer.id),
      auditActorId: data.userId,
    },
  };
}
