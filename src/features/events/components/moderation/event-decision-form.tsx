"use client";

import { DecisionPanel, type DecisionChoice } from "@/components/admin/decision-panel";
import { ADMIN } from "@/lib/config";

import { decideEventAction } from "../../moderation-actions";
import { eventDecisionSchema } from "../../schemas";

export type ModerationCheck = {
  name: "checkOrganizer" | "checkDate" | "checkVenue";
  label: string;
  /** What the event says, to compare with reality (organizer and status, date, venue). */
  fact: string;
  warning?: string;
};

/**
 * The decision step of an event review. When the event can be published, the three
 * checks come first: the administrator ticks each one after looking at it.
 */
export function EventDecisionForm({
  eventId,
  choices,
  checks,
  labels,
}: {
  eventId: string;
  choices: readonly DecisionChoice[];
  checks: { title: string; hint: string; items: readonly ModerationCheck[] } | null;
  labels: { reason: string; reasonPlaceholder: string; pending: string; done: string };
}) {
  return (
    <DecisionPanel
      schema={eventDecisionSchema}
      action={decideEventAction}
      target={{ eventId }}
      choices={choices}
      labels={labels}
      reasonMaxLength={ADMIN.reasonMaxLength}
      fields={(form) =>
        checks ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-xs font-bold tracking-[0.04em] uppercase">
              {checks.title}
            </legend>
            <p className="text-sm text-muted-foreground">{checks.hint}</p>
            {checks.items.map((item) => (
              <div key={item.name} className="rounded-md bg-muted px-3 py-2">
                <label className="flex min-h-11 items-start gap-3 text-sm">
                  <input
                    {...form.controlProps(item.name)}
                    type="checkbox"
                    className="mt-0.5 size-6 shrink-0 accent-success"
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="font-semibold">{item.label}</span>
                    <span className="break-words text-muted-foreground" dir="auto">
                      {item.fact}
                    </span>
                    {item.warning ? (
                      <span className="font-semibold text-destructive">{item.warning}</span>
                    ) : null}
                  </span>
                </label>
                <p
                  {...form.errorProps(item.name)}
                  className="ms-9 text-sm text-destructive empty:hidden"
                >
                  {form.fieldError(item.name)}
                </p>
              </div>
            ))}
          </fieldset>
        ) : null
      }
    />
  );
}
