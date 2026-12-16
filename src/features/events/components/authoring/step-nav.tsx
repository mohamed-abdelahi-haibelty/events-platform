"use client";

import { CheckIcon, ChevronDownIcon, CircleAlertIcon, SendIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link, useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import {
  type FillStep,
  type MissingByStep,
  stepProgress,
  type StepState,
  stepState,
} from "../../lib/editor-steps";
import { EDITOR_STEPS, type EditorStep } from "../../schemas";
import { useEditorHref } from "./editor-area";

/** The step names (navigation, overview checklist, review). */
export function useStepLabels(): Record<EditorStep, string> {
  const t = useTranslations("eventEditor.steps");
  return {
    basics: t("basics"),
    schedule: t("schedule"),
    registration: t("registration"),
    details: t("details"),
    review: t("review"),
  };
}

/** The round marker of a step: tick, missing count, or its number. */
function StepMarker({ state, number }: { state: StepState; number: number | null }) {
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
 * Progress through the four steps and the review: "Étape 2 sur 4", the share done and
 * the minutes left. A step behind is ticked only when nothing is missing in it; one
 * with missing items says how many. Phones pick the step from a menu, wide screens list
 * the steps (in a row, or down the side column from xl). A step with sections to save
 * passes `onNavigate`, which saves before leaving.
 */
export function StepNav({
  step,
  eventId,
  missing = {},
  onNavigate,
}: {
  step: EditorStep;
  eventId: string;
  /** Missing required items per step (submission rules). */
  missing?: MissingByStep;
  onNavigate?: (to: EditorStep) => void;
}) {
  const t = useTranslations("eventEditor");
  const labels = useStepLabels();
  const href = useEditorHref();
  const router = useRouter();
  const progress = stepProgress(step, missing);
  const go = (to: EditorStep) => (onNavigate ? onNavigate(to) : router.push(href(eventId, to)));
  const number = (entry: EditorStep) =>
    entry === "review" ? null : EDITOR_STEPS.indexOf(entry) + 1;
  const count = (entry: EditorStep) => (entry === "review" ? 0 : (missing[entry] ?? 0));
  const where =
    step === "review"
      ? labels.review
      : t("stepOf", { index: progress.index, total: progress.total, label: labels[step] });
  return (
    <nav aria-label={t("stepsLabel")} className="flex flex-col gap-3 rounded-lg bg-card p-4 xl:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <DropdownMenu>
          <DropdownMenuTrigger
            className="-ms-2 inline-flex min-h-11 items-center gap-1 rounded-sm px-2 text-small font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:hidden"
            aria-label={t("chooseStep", { current: where })}
          >
            {where}
            <ChevronDownIcon aria-hidden className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {EDITOR_STEPS.map((entry) => {
              const state = stepState(entry, step, missing);
              return (
                <DropdownMenuItem key={entry} onClick={() => go(entry)}>
                  <StepMarker state={state} number={number(entry)} />
                  <span aria-current={entry === step ? "step" : undefined}>
                    {labels[entry]}
                    {entry === "details" ? ` ${t("optional")}` : null}
                    {state === "missing" ? (
                      <span className="sr-only">
                        {" "}
                        · {t("stepMissing", { count: count(entry) })}
                      </span>
                    ) : null}
                  </span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        <p className="hidden text-small font-bold lg:block">{where}</p>
        <p className="text-small text-muted-foreground tabular-nums">
          {progress.minutesLeft
            ? t("progress", { percent: progress.percent, minutes: progress.minutesLeft })
            : t("progressDone", { percent: progress.percent })}
        </p>
      </div>
      <div
        role="progressbar"
        aria-label={t("progressLabel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out-soft motion-reduce:transition-none"
          style={{ width: `${Math.max(progress.percent, 4)}%` }}
        />
      </div>
      {/* lg: the steps in a row; xl (side column): one per line, with what is missing. */}
      <ol className="hidden flex-wrap gap-1 lg:flex xl:flex-col xl:flex-nowrap xl:gap-0.5">
        {EDITOR_STEPS.map((entry) => {
          const state = stepState(entry, step, missing);
          const active = entry === step;
          const className = cn(
            "group flex min-h-11 items-center gap-2.5 rounded-sm py-1.5 ps-1.5 pe-3 text-start text-small font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            "xl:w-full xl:gap-3 xl:py-2",
            active ? "bg-muted" : "hover:bg-muted/70",
          );
          const text = (
            <>
              <StepMarker state={state} number={number(entry)} />
              <span className="flex min-w-0 flex-col">
                <span>
                  {labels[entry]}
                  {entry === "details" ? (
                    <span className="font-normal text-muted-foreground"> {t("optional")}</span>
                  ) : null}
                </span>
                {state === "missing" ? (
                  <span className="text-xs font-semibold text-warning">
                    {t("stepMissing", { count: count(entry) })}
                  </span>
                ) : null}
              </span>
            </>
          );
          return (
            <li key={entry}>
              {onNavigate ? (
                <button
                  type="button"
                  aria-current={active ? "step" : undefined}
                  className={cn(className, "w-full")}
                  onClick={() => onNavigate(entry)}
                >
                  {text}
                </button>
              ) : (
                <Link
                  href={href(eventId, entry)}
                  aria-current={active ? "step" : undefined}
                  className={className}
                >
                  {text}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * The steps ahead of a new event, for the side column of the create page: each with
 * its estimate, the review last. Nothing to click yet: the draft does not exist.
 */
export function UpcomingSteps({ minutes }: { minutes: Record<FillStep, number> }) {
  const t = useTranslations("eventEditor");
  const labels = useStepLabels();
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
