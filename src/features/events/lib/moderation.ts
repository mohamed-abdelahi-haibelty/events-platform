import type { z } from "zod";

import type { eventStatusSchema } from "../schemas";
import { canTransitionEvent } from "./status";

type EventStatus = z.infer<typeof eventStatusSchema>;

/**
 * An administrator's moderation decisions. Moderation checks that the organizer, the
 * date and the venue are real; it does not judge quality.
 */
export type EventDecision = "publish" | "return" | "confirm" | "unpublish" | "cancel";

export type ModerationState = {
  status: EventStatus;
  /** A published event's date or venue changed since the last check. */
  recheckPending: boolean;
};

type DecisionPlan = {
  /** The only status the decision applies to. */
  from: EventStatus;
  to: EventStatus;
  audit:
    | "event.published"
    | "event.returned"
    | "event.recheck_confirmed"
    | "event.unpublished"
    | "event.cancelled";
  /** Every decision but publication explains itself to the organizer. */
  needsReason: boolean;
  email: "event-published" | "event-returned" | null;
};

const PLANS: Record<EventDecision, DecisionPlan> = {
  publish: {
    from: "submitted",
    to: "published",
    audit: "event.published",
    needsReason: false,
    email: "event-published",
  },
  return: {
    from: "submitted",
    to: "rejected",
    audit: "event.returned",
    needsReason: true,
    email: "event-returned",
  },
  // A re-check that finds the new date or venue real: the event stays published.
  confirm: {
    from: "published",
    to: "published",
    audit: "event.recheck_confirmed",
    needsReason: false,
    email: null,
  },
  unpublish: {
    from: "published",
    to: "archived",
    audit: "event.unpublished",
    needsReason: true,
    email: null,
  },
  cancel: {
    from: "published",
    to: "cancelled",
    audit: "event.cancelled",
    needsReason: true,
    email: null,
  },
};

const ORDER = [
  "publish",
  "return",
  "confirm",
  "unpublish",
  "cancel",
] as const satisfies readonly EventDecision[];

/** What a decision does: the new status, the audit action and the organizer's email. */
export function planEventDecision(decision: EventDecision) {
  const { to, audit, needsReason, email } = PLANS[decision];
  return { to, audit, needsReason, email };
}

/** Whether `decision` may be taken on an event in this state. */
export function canDecideEvent(state: ModerationState, decision: EventDecision): boolean {
  const plan = PLANS[decision];
  if (plan.from !== state.status) return false;
  if (decision === "confirm") return state.recheckPending;
  return canTransitionEvent(state.status, plan.to, "admin");
}

/** The decisions an administrator can take on an event in this state, in display order. */
export function decisionsForEvent(state: ModerationState): EventDecision[] {
  return ORDER.filter((decision) => canDecideEvent(state, decision));
}

/** Why an event is in the review tab: a new submission, or a published event that changed. */
export function reviewReason(state: ModerationState): "submitted" | "changed" | null {
  if (state.status === "submitted") return "submitted";
  if (state.status === "published" && state.recheckPending) return "changed";
  return null;
}
