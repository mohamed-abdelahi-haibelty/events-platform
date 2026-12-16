"use client";
import {
  DecisionPanel,
  type DecisionChoice,
  type DecisionLabels,
} from "@/components/admin/decision-panel";
import { ADMIN } from "@/lib/config";
import { decideAccountAction } from "../account-actions";
import { accountDecisionSchema } from "../account-schemas";

export function AccountDecisionForm({
  userId,
  choices,
  labels,
}: {
  userId: string;
  choices: readonly DecisionChoice[];
  labels: DecisionLabels;
}) {
  return (
    <DecisionPanel
      schema={accountDecisionSchema}
      action={decideAccountAction}
      target={{ userId }}
      choices={choices}
      labels={labels}
      reasonMaxLength={ADMIN.reasonMaxLength}
    />
  );
}
