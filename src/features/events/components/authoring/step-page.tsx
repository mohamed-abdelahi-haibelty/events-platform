"use client";

import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import { EDITOR_STEPS, type EditorStep } from "../../schemas";
import type { FillStep, MissingByStep } from "../../lib/editor-steps";
import { useEditorHref } from "./editor-area";
import { StepNav } from "./step-nav";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

/** What a section of the step tells the page: how to save it and whether it must. */
export type SectionHandle = { save: (quiet: boolean) => Promise<boolean>; isDirty: () => boolean };

type StepPageApi = {
  autosave: boolean;
  register: (key: string, handle: SectionHandle) => () => void;
  report: (key: string, state: SaveState) => void;
};

const StepPageContext = createContext<StepPageApi | null>(null);

export function useStepPage() {
  const api = use(StepPageContext);
  if (!api) throw new Error("A section is rendered outside its step page");
  return api;
}

/** One line for the whole step: the most pressing state among its sections. */
function overall(states: Iterable<SaveState>): SaveState {
  const all = new Set(states);
  for (const state of ["error", "saving", "dirty", "saved"] as const)
    if (all.has(state)) return state;
  return "idle";
}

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
  /** The status banner and share panel: above the steps on phones, under them from xl. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("eventEditor");
  const router = useRouter();
  const href = useEditorHref();
  const sections = useRef(new Map<string, SectionHandle>());
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const [busy, setBusy] = useState(false);

  const register = useCallback((key: string, handle: SectionHandle) => {
    sections.current.set(key, handle);
    return () => void sections.current.delete(key);
  }, []);
  const report = useCallback(
    (key: string, state: SaveState) =>
      setStates((current) => (current[key] === state ? current : { ...current, [key]: state })),
    [],
  );
  const api = useMemo(() => ({ autosave, register, report }), [autosave, register, report]);

  // Unsaved changes: the browser asks before closing or reloading the page.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if ([...sections.current.values()].some((section) => section.isDirty()))
        event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  /** Saves every section with changes; true when all of them are saved. */
  async function saveAll() {
    setBusy(true);
    let saved = true;
    // A snapshot: the sections present now (the map may change while saving).
    for (const section of [...sections.current.values()])
      if (section.isDirty()) saved = (await section.save(false)) && saved;
    setBusy(false);
    return saved;
  }

  async function leave(to: EditorStep) {
    if (await saveAll()) router.push(href(eventId, to));
  }

  const index = EDITOR_STEPS.indexOf(step);
  const previous = EDITOR_STEPS[index - 1];
  const next = EDITOR_STEPS[index + 1] ?? "review";
  const state = overall(Object.values(states));
  const status: Record<SaveState, string> = {
    // The draft banner already says it saves itself: the line is for changes only.
    idle: "",
    dirty: autosave ? t("save.pending") : t("save.unsaved"),
    saving: t("save.saving"),
    saved: t("save.saved"),
    error: t("save.error"),
  };

  return (
    <StepPageContext value={api}>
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
    </StepPageContext>
  );
}
