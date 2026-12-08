"use client";

import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Link, useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { stepProgress } from "../../lib/editor-steps";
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

/**
 * Progress through the four steps and the review: "Étape 2 sur 4", the share done and
 * the minutes left, with the steps listed on desktop and a step picker on phones. A
 * step with sections to save passes `onNavigate`, which saves before leaving.
 */
export function StepNav({
  step,
  eventId,
  onNavigate,
}: {
  step: EditorStep;
  eventId: string;
  onNavigate?: (to: EditorStep) => void;
}) {
  const t = useTranslations("eventEditor");
  const labels = useStepLabels();
  const href = useEditorHref();
  const router = useRouter();
  const progress = stepProgress(step);
  const current = EDITOR_STEPS.indexOf(step);
  const go = (to: EditorStep) => (onNavigate ? onNavigate(to) : router.push(href(eventId, to)));
  const name = (entry: EditorStep) =>
    entry === "details" ? `${labels.details} ${t("optional")}` : labels[entry];
  const item =
    "flex min-h-11 w-full items-center gap-2 rounded-sm px-3 text-start text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
  const where =
    step === "review"
      ? labels.review
      : t("stepOf", { index: progress.index, total: progress.total, label: labels[step] });
  return (
    <nav aria-label={t("stepsLabel")} className="flex flex-col gap-2 rounded-lg bg-card p-4">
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
            {EDITOR_STEPS.map((entry, index) => (
              <DropdownMenuItem key={entry} onClick={() => go(entry)}>
                {index < current ? (
                  <CheckIcon aria-hidden />
                ) : (
                  <span aria-hidden className="size-4" />
                )}
                <span aria-current={entry === step ? "step" : undefined}>
                  {entry === "review"
                    ? name(entry)
                    : `${t("stepNumber", { index: index + 1 })} ${name(entry)}`}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <p className="hidden text-small font-bold lg:block">{where}</p>
        <p className="text-small text-muted-foreground">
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
          className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none"
          style={{ width: `${Math.max(progress.percent, 4)}%` }}
        />
      </div>
      <ol className="hidden flex-wrap gap-1 lg:flex">
        {EDITOR_STEPS.map((entry, index) => {
          const active = entry === step;
          const className = cn(
            item,
            "w-auto",
            active ? "bg-primary text-primary-foreground" : "bg-muted",
          );
          const text = (
            <>
              {index < current ? (
                <CheckIcon aria-hidden className="size-4" />
              ) : entry === "review" ? null : (
                <span aria-hidden>{t("stepNumber", { index: index + 1 })}</span>
              )}
              {name(entry)}
            </>
          );
          return (
            <li key={entry}>
              {onNavigate ? (
                <button
                  type="button"
                  aria-current={active ? "step" : undefined}
                  className={className}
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
