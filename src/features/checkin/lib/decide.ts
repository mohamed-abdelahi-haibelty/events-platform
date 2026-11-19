/** How a check-in was recorded: the paid scanner, a manual validation or a walk-in. */
export const CHECK_IN_METHODS = ["qr", "manual", "walk_in"] as const;
export type CheckInMethod = (typeof CHECK_IN_METHODS)[number];

/** The check-in that already counts for this registration and day. */
export type ExistingCheckIn = { id: string; at: Date; method: CheckInMethod };

/**
 * The answer to one check-in attempt. Shared by manual validation, the online scanner
 * and the offline scanner, so all three refuse the same cases in the same order.
 */
export type CheckInDecision =
  | { outcome: "valid" }
  | { outcome: "already_used"; original: ExistingCheckIn }
  | { outcome: "cancelled" }
  | { outcome: "wrong_event" }
  | { outcome: "not_event_day" };

/**
 * Decides an attempt from facts read under lock:
 * - `registration`: the registration named by the attempt, or null when it does not exist;
 * - `eventId`: the event being checked in;
 * - `day`: whether the chosen day is a valid day for this attempt (`chooseCheckInDay`);
 * - `existing`: the check-in already counted for this registration on that day.
 *
 * Order: a person of another event (or nobody) is refused first, then a cancelled
 * registration, then the wrong day; only then does "already checked in" apply, so a
 * refusal never reveals attendance it should not.
 */
export function decideCheckIn({
  registration,
  eventId,
  dayIsValid,
  existing,
}: {
  registration: { eventId: string; status: "confirmed" | "cancelled" } | null;
  eventId: string;
  dayIsValid: boolean;
  existing: ExistingCheckIn | null;
}): CheckInDecision {
  if (!registration || registration.eventId !== eventId) return { outcome: "wrong_event" };
  if (registration.status === "cancelled") return { outcome: "cancelled" };
  if (!dayIsValid) return { outcome: "not_event_day" };
  if (existing) return { outcome: "already_used", original: existing };
  return { outcome: "valid" };
}

/** The error code each refusal answers with. */
export const DECISION_CODES = {
  already_used: "QR_ALREADY_USED",
  cancelled: "REGISTRATION_CANCELLED",
  wrong_event: "QR_WRONG_EVENT",
  not_event_day: "NOT_EVENT_DAY",
} as const satisfies Record<Exclude<CheckInDecision["outcome"], "valid">, string>;
