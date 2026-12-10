"use client";

import { DecisionPanel, type DecisionChoice } from "@/components/admin/decision-panel";
import { ADMIN } from "@/lib/config";

import { decideOrganizerAction, decideOrganizerNameAction } from "../review-actions";
import { organizerDecisionSchema, organizerNameDecisionSchema } from "../schemas";

/** The decision step of an organizer review, bound to its schema and action. */
export function OrganizerDecisionForm({
  organizerId,
  choices,
  labels,
}: {
  organizerId: string;
  choices: readonly DecisionChoice[];
  labels: { reason: string; reasonPlaceholder: string; pending: string; done: string };
}) {
  return (
    <DecisionPanel
      schema={organizerDecisionSchema}
      action={decideOrganizerAction}
      target={{ organizerId }}
      choices={choices}
      labels={labels}
      reasonMaxLength={ADMIN.reasonMaxLength}
    />
  );
}

/** The decision on a verified organizer's new name: accept, or refuse with a reason. */
export function OrganizerNameDecisionForm({
  requestId,
  choices,
  labels,
}: {
  requestId: string;
  choices: readonly DecisionChoice[];
  labels: { reason: string; reasonPlaceholder: string; pending: string; done: string };
}) {
  return (
    <DecisionPanel
      schema={organizerNameDecisionSchema}
      action={decideOrganizerNameAction}
      target={{ requestId }}
      choices={choices}
      labels={labels}
      reasonMaxLength={ADMIN.reasonMaxLength}
    />
  );
}
