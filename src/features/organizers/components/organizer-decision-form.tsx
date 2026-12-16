"use client";

import {
  DecisionPanel,
  type DecisionChoice,
  type DecisionLabels,
} from "@/components/admin/decision-panel";
import type { Href } from "@/lib/i18n/navigation";
import { ADMIN } from "@/lib/config";

import { decideOrganizerAction, decideOrganizerNameAction } from "../review-actions";
import { organizerDecisionSchema, organizerNameDecisionSchema } from "../schemas";

/** The decision step of an organizer review, bound to its schema and action. */
export function OrganizerDecisionForm({
  organizerId,
  choices,
  labels,
  next = null,
}: {
  organizerId: string;
  choices: readonly DecisionChoice[];
  labels: DecisionLabels;
  /** The next pending application, offered after the decision (review page only). */
  next?: { href: Href; label: string } | null;
}) {
  return (
    <DecisionPanel
      schema={organizerDecisionSchema}
      action={decideOrganizerAction}
      target={{ organizerId }}
      choices={choices}
      labels={labels}
      next={next}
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
  labels: DecisionLabels;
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
