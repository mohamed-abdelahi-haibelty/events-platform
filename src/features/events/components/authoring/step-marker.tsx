import { CheckIcon, CircleAlertIcon, SendIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

import { EDITOR_STEPS, type FillStep, type StepState } from "../../lib/editor-steps";

// No client hooks: the create page renders the list on the server (no script for it),
// and the step navigation of the editor reuses the marker.

/** The round marker of a step: tick, missing count, or its number. */
export function StepMarker({ state, number }: { state: StepState; number: number | null }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold tabular-nums",
        state === "done" && "bg-brand-lime text-foreground",
        state === "missing" && "bg-brand-peach text-foreground",
        state === "current" && "bg-primary text-primary-foreground",
        state === "upcoming" && "bg-muted text-muted-foreground",
      )}
    >
      {state === "done" ? (
        <CheckIcon className="size-4" strokeWidth={3} />
      ) : state === "missing" ? (
        <CircleAlertIcon className="size-4" />
      ) : number === null ? (
        <SendIcon className="size-3.5 rtl:-scale-x-100" />
      ) : (
        number
      )}
    </span>
  );
}

/**
 * The steps ahead of a new event, for the side column of the create page: each with
 * its estimate, the review last. Nothing to click yet: the draft does not exist.
 */
export function UpcomingSteps({ minutes }: { minutes: Record<FillStep, number> }) {
  const t = useTranslations("eventEditor");
  const tSteps = useTranslations("eventEditor.steps");
  const labels: Record<(typeof EDITOR_STEPS)[number], string> = {
    basics: tSteps("basics"),
    schedule: tSteps("schedule"),
    registration: tSteps("registration"),
    details: tSteps("details"),
    review: tSteps("review"),
  };
  return (
    <ol aria-label={t("stepsLabel")} className="flex flex-col gap-0.5">
      {EDITOR_STEPS.map((entry, index) => (
        <li key={entry} className="flex min-h-11 items-center gap-3 py-1.5 text-small">
          <StepMarker state="upcoming" number={entry === "review" ? null : index + 1} />
          <span className="flex min-w-0 flex-col">
            <span className="font-semibold">
              {labels[entry]}
              {entry === "details" ? (
                <span className="font-normal text-muted-foreground"> {t("optional")}</span>
              ) : null}
            </span>
            {entry === "review" ? null : (
              <span className="text-xs text-muted-foreground tabular-nums">
                {t("stepMinutes", { minutes: minutes[entry] })}
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
