"use client";

import { useTranslations } from "next-intl";

import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { EDITOR_STEPS, type EditorStep } from "../../schemas";

/**
 * Progress through the seven steps: bars on phones ("Step 2 of 7 · When and where"),
 * a step list on desktop. A step with unsaved changes passes `onNavigate`, which
 * saves before leaving.
 */
export function StepNav({
  step,
  eventId,
  onNavigate,
}: {
  step: EditorStep;
  eventId?: string;
  onNavigate?: (to: EditorStep) => void;
}) {
  const t = useTranslations("eventEditor");
  const labels: Record<EditorStep, string> = {
    basics: t("steps.basics"),
    schedule: t("steps.schedule"),
    programme: t("steps.programme"),
    registration: t("steps.registration"),
    media: t("steps.media"),
    sponsors: t("steps.sponsors"),
    review: t("steps.review"),
  };
  const current = EDITOR_STEPS.indexOf(step);
  const item =
    "flex min-h-11 w-full items-center gap-2 rounded-sm px-3 text-start text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
  return (
    <nav aria-label={t("stepsLabel")} className="flex flex-col gap-2">
      <div className="grid grid-cols-7 gap-1" aria-hidden>
        {EDITOR_STEPS.map((entry, index) => (
          <span
            key={entry}
            className={cn("h-1.5 rounded-full", index <= current ? "bg-primary" : "bg-border")}
          />
        ))}
      </div>
      <p className="text-small font-semibold text-muted-foreground">
        {t("stepOf", { index: current + 1, total: EDITOR_STEPS.length, label: labels[step] })}
      </p>
      <ol className="hidden flex-wrap gap-1 lg:flex">
        {EDITOR_STEPS.map((entry, index) => {
          const active = entry === step;
          const className = cn(
            item,
            "w-auto",
            active ? "bg-primary text-primary-foreground" : "bg-card",
          );
          const text = `${index + 1}. ${labels[entry]}`;
          return (
            <li key={entry}>
              {onNavigate || !eventId ? (
                <button
                  type="button"
                  aria-current={active ? "step" : undefined}
                  className={className}
                  onClick={() => onNavigate?.(entry)}
                >
                  {text}
                </button>
              ) : (
                <Link
                  href={{
                    pathname: "/organizer/events/[id]",
                    params: { id: eventId },
                    query: { step: entry },
                  }}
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
