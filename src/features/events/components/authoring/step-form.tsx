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
import type { z } from "zod";

import { FormAlert } from "@/components/forms/form-alert";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EVENT_AUTHORING } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";
import type { SafeAction } from "@/lib/safe-action";

import { EDITOR_STEPS, type EditorStep } from "../../schemas";
import { nestValues } from "./nest-values";
import { StepNav } from "./step-nav";

export type StepFormApi = Pick<
  ReturnType<typeof useActionForm<unknown>>,
  "controlProps" | "labelProps" | "errorProps" | "fieldError"
> & {
  /** For values set without a native input event (uploads, list edits, switches). */
  changed: () => void;
};
type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

const StepFormContext = createContext<StepFormApi | null>(null);

/** Renders a step's fields with the form's field wiring (from context). */
function StepFields({ render }: { render: (form: StepFormApi) => ReactNode }) {
  const api = use(StepFormContext);
  return api ? render(api) : null;
}

/**
 * One step of the event editor. Drafts save themselves a moment after the last change
 * (and before leaving the step); published events save on demand. A published
 * event's new date or venue is saved only after the organizer confirms it.
 */
export function StepForm({
  step,
  eventId,
  autosave,
  schema,
  action,
  children,
}: {
  step: Exclude<EditorStep, "review">;
  eventId: string;
  autosave: boolean;
  schema: z.ZodType;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  children: (form: StepFormApi) => ReactNode;
}) {
  const t = useTranslations("eventEditor");
  const router = useRouter();
  const [state, setState] = useState<SaveState>("idle");
  const [confirming, setConfirming] = useState(false);
  const confirmedRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dirty = useRef(false);

  const form = useActionForm({
    schema,
    action: async (input, locale) => {
      const result = await action(input, locale);
      if (!result.ok && result.error.code === "CONFIRMATION_REQUIRED") setConfirming(true);
      return result;
    },
    readValues: (element) => nestValues(readForm(element)),
  });
  const { submit } = form;

  const save = useCallback(
    async (quiet: boolean) => {
      clearTimeout(timer.current);
      setState("saving");
      dirty.current = false;
      const saved = await submit({ quiet });
      if (!saved) dirty.current = true;
      setState(saved ? "saved" : "error");
      return saved;
    },
    [submit],
  );

  const changed = useCallback(() => {
    dirty.current = true;
    setState("dirty");
    if (!autosave) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(true), EVENT_AUTHORING.autosaveDelayMs);
  }, [autosave, save]);

  // Unsaved changes: the browser asks before closing or reloading the page.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
    };
  }, []);

  /** Saves pending changes first; stays on the step if they cannot be saved. */
  async function leave(to: EditorStep) {
    if (dirty.current && !(await save(false))) return;
    router.push({
      pathname: "/organizer/events/[id]",
      params: { id: eventId },
      query: { step: to },
    });
  }

  const { controlProps, labelProps, errorProps, fieldError } = form;
  const api = useMemo(
    () => ({ controlProps, labelProps, errorProps, fieldError, changed }),
    [controlProps, labelProps, errorProps, fieldError, changed],
  );

  const index = EDITOR_STEPS.indexOf(step);
  const previous = EDITOR_STEPS[index - 1];
  const next = EDITOR_STEPS[index + 1] ?? "review";
  const status: Record<SaveState, string> = {
    idle: autosave ? t("save.auto") : "",
    dirty: autosave ? t("save.pending") : t("save.unsaved"),
    saving: t("save.saving"),
    saved: t("save.saved"),
    error: t("save.error"),
  };

  return (
    <>
      <StepNav step={step} onNavigate={leave} />
      <form
        {...form.formProps}
        onSubmit={(event) => {
          event.preventDefault();
          void save(false);
        }}
        onChange={changed}
        className="flex flex-col gap-4 rounded-lg bg-card p-4 lg:p-6"
      >
        <input type="hidden" name="step" value={step} />
        <input type="hidden" name="eventId" value={eventId} />
        <input ref={confirmedRef} type="hidden" name="confirmed" defaultValue="false" />
        <StepFormContext value={api}>
          <StepFields render={children} />
        </StepFormContext>
        <FormAlert message={form.formError} />
        <p
          role="status"
          aria-live="polite"
          className="text-small text-muted-foreground empty:hidden"
        >
          {status[state]}
        </p>
        <div className="flex flex-col-reverse gap-2 lg:flex-row lg:justify-between">
          {previous ? (
            <Button type="button" variant="secondary" onClick={() => void leave(previous)}>
              <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
              {t("previous")}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 lg:flex-row">
            {autosave ? null : (
              <Button type="submit" variant="secondary" disabled={form.pending}>
                <CheckIcon aria-hidden />
                {t("saveChanges")}
              </Button>
            )}
            <Button type="button" disabled={form.pending} onClick={() => void leave(next)}>
              {t("continue")}
              <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
            </Button>
          </div>
        </div>
      </form>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("confirmChange.title")}</DialogTitle>
            <DialogDescription>{t("confirmChange.text")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
              {t("confirmChange.cancel")}
            </Button>
            <Button
              type="button"
              onClick={() => {
                setConfirming(false);
                if (confirmedRef.current) confirmedRef.current.value = "true";
                void save(false).finally(() => {
                  if (confirmedRef.current) confirmedRef.current.value = "false";
                });
              }}
            >
              {t("confirmChange.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
