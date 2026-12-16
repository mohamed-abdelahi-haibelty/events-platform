"use client";

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

import { FILL_STEPS, type MissingByStep, stepProgress } from "../../lib/editor-steps";
import type { EditorStep } from "../../schemas";
import { sectionId } from "./section-id";
import { StepMarker } from "./step-marker";
import { useStepLabels } from "./step-nav";

/**
 * The contents of an added event's page: how complete it is, each section with a link to
 * it, and every missing item leading to where it is entered.
 */
export function ListingContents({
  missing,
  missingLabels,
}: {
  missing: MissingByStep;
  missingLabels: readonly { label: string; step: EditorStep }[];
}) {
  const t = useTranslations("eventEditor");
  const labels = useStepLabels();
  const { percent } = stepProgress("basics", missing, true);
  const link =
    "flex min-h-11 items-center gap-2.5 rounded-sm px-1.5 text-small font-semibold hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
  return (
    <nav aria-label={t("contents")} className="flex flex-col gap-3 rounded-lg bg-card p-4">
      <p className="text-small font-bold">{t("progressWhole", { percent })}</p>
      <div
        role="progressbar"
        aria-label={t("progressLabel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${Math.max(percent, 4)}%` }}
        />
      </div>
      {/* A phone gets one line, so the fields (each marked) are not pushed down. */}
      {missingLabels[0] ? (
        <a href={`#${sectionId(missingLabels[0].step)}`} className={cn(link, "lg:hidden")}>
          <span className="text-warning underline underline-offset-4">
            {t("stepMissing", { count: missingLabels.length })}
          </span>
        </a>
      ) : null}
      {missingLabels.length ? (
        <ul aria-label={t("review.missing")} className="hidden flex-col gap-0.5 lg:flex">
          {missingLabels.map(({ label, step }) => (
            <li key={label}>
              <a href={`#${sectionId(step)}`} className={link}>
                <span className="text-warning">{label}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <ol className="hidden flex-col gap-0.5 border-t border-border pt-2 lg:flex">
        {FILL_STEPS.map((entry, index) => (
          <li key={entry}>
            <a href={`#${sectionId(entry)}`} className={link}>
              <StepMarker state={missing[entry] ? "missing" : "done"} number={index + 1} />
              {labels[entry]}
            </a>
          </li>
        ))}
        {(["team", "preview"] as const).map((entry) => (
          <li key={entry}>
            <a href={`#${sectionId(entry)}`} className={link}>
              {entry === "team" ? t("sectionTeam") : t("sectionPreview")}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
