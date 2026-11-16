"use client";

import { DecisionPanel, type DecisionChoice } from "@/components/admin/decision-panel";
import { ADMIN } from "@/lib/config";

import { decideClaimAction } from "../review-actions";
import { claimDecisionSchema } from "../schemas";

/**
 * The decision on a claim: approve (transfer the event) or refuse with a reason. When
 * the event's main button is not "register", approving can also switch it.
 */
export function ClaimDecisionForm({
  claimId,
  choices,
  switchLabel,
  labels,
}: {
  claimId: string;
  choices: readonly DecisionChoice[];
  /** Offered when the button is another mode; `null` hides the choice. */
  switchLabel: { label: string; hint: string } | null;
  labels: { reason: string; reasonPlaceholder: string; pending: string; done: string };
}) {
  return (
    <DecisionPanel
      schema={claimDecisionSchema}
      action={decideClaimAction}
      target={{ claimId }}
      choices={choices}
      labels={labels}
      reasonMaxLength={ADMIN.reasonMaxLength}
      fields={(form) =>
        switchLabel ? (
          <label className="flex min-h-11 items-start gap-3 rounded-md bg-muted px-3 py-2 text-sm">
            <input
              {...form.controlProps("switchToRegister")}
              type="checkbox"
              className="mt-0.5 size-6 shrink-0 accent-success"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">{switchLabel.label}</span>
              <span className="text-muted-foreground">{switchLabel.hint}</span>
            </span>
          </label>
        ) : null
      }
    />
  );
}
