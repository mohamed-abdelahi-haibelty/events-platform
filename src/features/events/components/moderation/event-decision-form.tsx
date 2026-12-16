"use client";

import { useState } from "react";

import {
  DecisionPanel,
  type DecisionChoice,
  type DecisionLabels,
} from "@/components/admin/decision-panel";
import { ADMIN } from "@/lib/config";
import type { Href } from "@/lib/i18n/navigation";

import { decideEventAction } from "../../moderation-actions";
import { eventDecisionSchema } from "../../schemas";

export type ModerationCheck = {
  name: "checkOrganizer" | "checkDate" | "checkVenue";
  label: string;
  /** What the event says, to compare with reality (organizer and status, date, venue). */
  fact: string;
  warning?: string;
  /** A way to check the fact (the venue on a map), opened in a new tab. */
  link?: { href: string; label: string };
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
  next,
}: {
  eventId: string;
  choices: readonly DecisionChoice[];
  checks: {
    title: string;
    hint: string;
    /** One line for every unticked check ("Cochez les 3 contrôles pour publier."). */
    missing: string;
    items: readonly ModerationCheck[];
  } | null;
  labels: DecisionLabels;
  next: { href: Href; label: string } | null;
}) {
  const [checked, setChecked] = useState(0);
  return (
    <DecisionPanel
      schema={eventDecisionSchema}
      action={decideEventAction}
      target={{ eventId }}
      choices={choices}
      labels={labels}
      next={next}
      reasonMaxLength={ADMIN.reasonMaxLength}
      fields={(form) =>
        checks ? (
          <fieldset
            className="flex flex-col gap-2"
            onChange={(event) =>
              setChecked(event.currentTarget.querySelectorAll("input:checked").length)
            }
          >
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
                {item.link ? (
                  <a
                    href={item.link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ms-9 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
                  >
                    {item.link.label}
                  </a>
                ) : null}
                {/* Announced with its box; the visible summary is below the list. */}
                <p {...form.errorProps(item.name)} className="sr-only">
                  {form.fieldError(item.name)}
                </p>
              </div>
            ))}
            {checks.items.some((item) => form.fieldError(item.name)) ? (
              <p className="flex flex-wrap gap-x-2 text-sm font-semibold text-destructive">
                <span>{checks.missing}</span>
                <span className="tabular-nums" dir="ltr">
                  {checked}/{checks.items.length}
                </span>
              </p>
            ) : null}
          </fieldset>
        ) : null
      }
    />
  );
}
