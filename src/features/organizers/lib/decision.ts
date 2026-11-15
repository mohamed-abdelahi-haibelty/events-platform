import { canTransitionOrganizer, type OrganizerStatus } from "./status";

export type OrganizerDecision = "approve" | "reject" | "suspend" | "reinstate";

type DecisionPlan = {
  /** The only status the decision applies to ("approve" a pending application, never a suspension). */
  from: OrganizerStatus;
  to: OrganizerStatus;
  audit:
    "organizer.approved" | "organizer.rejected" | "organizer.suspended" | "organizer.reinstated";
  /** The applicant is told about approval and refusal; suspension notices are not specified. */
  email: "organizer-approved" | "organizer-rejected" | null;
};

const PLANS: Record<OrganizerDecision, DecisionPlan> = {
  approve: {
    from: "pending",
    to: "approved",
    audit: "organizer.approved",
    email: "organizer-approved",
  },
  reject: {
    from: "pending",
    to: "rejected",
    audit: "organizer.rejected",
    email: "organizer-rejected",
  },
  suspend: { from: "approved", to: "suspended", audit: "organizer.suspended", email: null },
  reinstate: { from: "suspended", to: "approved", audit: "organizer.reinstated", email: null },
};
const ORDER = [
  "approve",
  "reject",
  "suspend",
  "reinstate",
] as const satisfies readonly OrganizerDecision[];

/** What an administrator's decision does. */
export function planOrganizerDecision(decision: OrganizerDecision) {
  const { to, audit, email } = PLANS[decision];
  return { to, audit, email };
}

/** Whether `decision` may be taken on an organizer currently in `status`. */
export function canDecide(status: OrganizerStatus, decision: OrganizerDecision): boolean {
  const plan = PLANS[decision];
  return plan.from === status && canTransitionOrganizer(status, plan.to, "admin");
}

/** The decisions an administrator can take on an organizer in this status, in display order. */
export function decisionsFor(status: OrganizerStatus): OrganizerDecision[] {
  return ORDER.filter((decision) => canDecide(status, decision));
}
