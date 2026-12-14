"use client";

import { DecisionPanel, type DecisionChoice } from "@/components/admin/decision-panel";
import { ADMIN } from "@/lib/config";

import { adminOptionDecisionAction } from "../actions";
import { adminOptionDecisionSchema } from "../schemas";

/** Close without a deal, or deactivate, with a reason the organizer will read. */
export function AdminOptionDecisionForm({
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
      schema={adminOptionDecisionSchema}
      action={adminOptionDecisionAction}
      target={{ requestId }}
      choices={choices}
      labels={labels}
      reasonMaxLength={ADMIN.reasonMaxLength}
    />
  );
}
