"use client";

import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import { EDITOR_STEPS, type EditorStep } from "../../schemas";
import type { FillStep, MissingByStep } from "../../lib/editor-steps";
import { useEditorHref } from "./editor-area";
import { SectionsContext, type SaveState, useSections } from "./sections";
import { StepNav } from "./step-nav";

/**
 * One step of the editor: its sections (each saved on its own, automatically for a
 * draft), the progress at the top and one footer. Leaving the step saves what changed
 * first, and stays if something cannot be saved. On a published event a save is public at
 * once: saving is the main button, and moving on says that it saves.
 */
export function StepPage({
  step,
  eventId,
  autosave,
  missing = {},
  whole = false,
  missingFields,
  aside,
  children,
}: {
  step: FillStep;
  eventId: string;
  autosave: boolean;
  /** Missing required items per step, for the progress. */
  missing?: MissingByStep;
  /** The progress judges every step (see `StepNav`). */
  whole?: boolean;
  /** Required fields still empty, marked beside their labels. */
  missingFields?: readonly string[];
  /** The status banner and share panel: above the steps on phones, under them from xl. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("eventEditor");
  const router = useRouter();
  const href = useEditorHref();
  const { api, state, busy } = useSections(autosave, missingFields);
  const { saveAll } = api;

  async function leave(to: EditorStep) {
    if (await saveAll()) router.push(href(eventId, to));
  }

  const index = EDITOR_STEPS.indexOf(step);
  const previous = EDITOR_STEPS[index - 1];
  const next = EDITOR_STEPS[index + 1] ?? "review";
  const status: Record<SaveState, string> = {
    // The draft banner already says it saves itself: the line is for changes only.
    idle: "",
    dirty: autosave ? t("save.pending") : t("save.unsaved"),
    saving: t("save.saving"),
    saved: t("save.saved"),
    error: t("save.error"),
  };

  return (
    <SectionsContext value={api}>
      {/* Wide screens: the step beside a sticky column with the steps and the banner. */}
      <div className="flex flex-col gap-3 xl:grid xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
        <div className="flex flex-col gap-3 xl:sticky xl:top-6 xl:col-start-2 xl:row-start-1">
          {aside}
          <div className="xl:order-first">
            <StepNav
              step={step}
              eventId={eventId}
              missing={missing}
              whole={whole}
              onNavigate={(to) => void leave(to)}
            />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3 xl:col-start-1 xl:row-start-1">
          {children}
          <div className="flex flex-col gap-3 rounded-lg bg-card p-4 lg:p-6">
            <p
              role="status"
              aria-live="polite"
              className="text-small text-muted-foreground empty:hidden"
            >
              {status[state]}
            </p>
            <div className="flex flex-col-reverse gap-2 lg:flex-row lg:items-center lg:justify-between">
              {previous ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void leave(previous)}
                >
                  <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
                  {t("previous")}
                </Button>
              ) : (
                <span />
              )}
              <div className="flex flex-col-reverse gap-2 lg:flex-row lg:items-center">
                {autosave ? null : (
                  <Button type="button" disabled={busy} onClick={() => void saveAll()}>
                    <CheckIcon aria-hidden />
                    {t("saveChanges")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant={autosave ? "default" : "secondary"}
                  disabled={busy}
                  onClick={() => void leave(next)}
                >
                  {!autosave && (state === "dirty" || state === "error")
                    ? t("saveAndContinue")
                    : next === "review"
                      ? t("toReview")
                      : t("continue")}
                  <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </SectionsContext>
  );
}
