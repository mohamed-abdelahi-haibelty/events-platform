"use client";

import {
  DecisionPanel,
  type DecisionChoice,
  type DecisionLabels,
} from "@/components/admin/decision-panel";
import { ADMIN } from "@/lib/config";

import { adminOptionDecisionAction } from "../actions";
import { adminOptionDecisionSchema } from "../schemas";
import { useOptionOutcome } from "./use-option-outcome";

/** Close without a deal, or deactivate, with a reason the organizer will read. */
export function AdminOptionDecisionForm({
  requestId,
  choice,
  listQuery,
  labels,
}: {
  requestId: string;
  choice: DecisionChoice;
  listQuery: Readonly<Record<string, string>>;
  labels: DecisionLabels;
}) {
  const showOutcome = useOptionOutcome(requestId, listQuery);
  return (
    <DecisionPanel
      schema={adminOptionDecisionSchema}
      action={adminOptionDecisionAction}
      target={{ requestId }}
      choices={[choice]}
      labels={labels}
      reasonMaxLength={ADMIN.reasonMaxLength}
      onDone={(decision) => showOutcome(decision === "cancel" ? "closed" : "deactivated")}
    />
  );
}
