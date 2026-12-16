"use client";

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
import type { SafeAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

import type { EditorSection } from "../../schemas";
import { nestValues } from "./nest-values";
import { useStepPage } from "./sections";

export type StepFormApi = Pick<
  ReturnType<typeof useActionForm<unknown>>,
  "controlProps" | "labelProps" | "errorProps" | "fieldError"
> & {
  /** "À compléter" when the saved listing still lacks this required field. */
  missingLabel?: (name: string) => string | undefined;
  /** For values set without a native input event (uploads, list edits, switches). */
  changed: () => void;
};

const StepFormContext = createContext<StepFormApi | null>(null);

/** Renders a section's fields with the form's field wiring (from context). */
function StepFields({ render }: { render: (form: StepFormApi) => ReactNode }) {
  const api = use(StepFormContext);
  return api ? render(api) : null;
}

/**
 * One section of an editor step, saved on its own: a draft a moment after the last
 * change (and before leaving the step), a published event when the organizer saves.
 * A published event's new date or venue is saved only after the organizer confirms it.
 */
export function StepForm({
  step,
  eventId,
  schema,
  action,
  title,
  intro,
  sectionKey = step,
  className,
  children,
}: {
  step: EditorSection;
  eventId: string;
  schema: z.ZodType;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  /** The section's heading, when the step has more than one. */
  title?: string;
  intro?: string;
  /** Distinguishes two sections saving the same kind (one per translation). */
  sectionKey?: string;
  className?: string;
  children: (form: StepFormApi) => ReactNode;
}) {
  const t = useTranslations("eventEditor");
  const page = useStepPage();
  const { autosave, register, report, isMissing } = page;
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
      report(sectionKey, "saving");
      dirty.current = false;
      const saved = await submit({ quiet });
      if (!saved) dirty.current = true;
      report(sectionKey, saved ? "saved" : "error");
      return saved;
    },
    [submit, report, sectionKey],
  );

  const changed = useCallback(() => {
    dirty.current = true;
    report(sectionKey, "dirty");
    if (!autosave) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(true), EVENT_AUTHORING.autosaveDelayMs);
  }, [autosave, save, report, sectionKey]);

  // The page holds one stable handle per section, calling the latest `save`.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);
  useEffect(() => {
    const unregister = register(sectionKey, {
      save: (quiet) => saveRef.current(quiet),
      isDirty: () => dirty.current,
    });
    return () => {
      unregister();
      clearTimeout(timer.current);
    };
  }, [register, sectionKey]);

  const { controlProps, labelProps, errorProps, fieldError } = form;
  const api = useMemo(
    () => ({
      controlProps,
      labelProps,
      errorProps,
      fieldError,
      missingLabel: (name: string) => (isMissing(name) ? t("fieldMissing") : undefined),
      changed,
    }),
    [controlProps, labelProps, errorProps, fieldError, isMissing, changed, t],
  );
  const headingId = `${sectionKey}-${eventId}-title`;

  return (
    <>
      <form
        {...form.formProps}
        aria-labelledby={title ? headingId : undefined}
        onSubmit={(event) => {
          event.preventDefault();
          void save(false);
        }}
        onChange={changed}
        className={cn("flex flex-col gap-4 rounded-lg bg-card p-4 lg:p-6", className)}
      >
        {title ? (
          <div className="flex flex-col gap-1">
            <h2 id={headingId} className="font-display text-h3">
              {title}
            </h2>
            {intro ? <p className="text-small text-pretty text-muted-foreground">{intro}</p> : null}
          </div>
        ) : null}
        <input type="hidden" name="step" value={step} />
        <input type="hidden" name="eventId" value={eventId} />
        <input ref={confirmedRef} type="hidden" name="confirmed" defaultValue="false" />
        <StepFormContext value={api}>
          <StepFields render={children} />
        </StepFormContext>
        <FormAlert message={form.formError} />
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
