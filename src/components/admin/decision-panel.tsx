"use client";

import { CheckIcon, XIcon } from "lucide-react";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { z } from "zod";

import { FormAlert } from "@/components/forms/form-alert";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useRouter } from "@/lib/i18n/navigation";
import type { SafeAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

export type DecisionChoice = {
  /** Sent as `decision`. */
  value: string;
  label: string;
  tone: "approve" | "reject";
};

type DecisionPanelProps = {
  schema: z.ZodType;
  action: SafeAction<unknown>;
  /** Identifies the reviewed item (`{ organizerId: "…" }`), sent with every decision. */
  target: Readonly<Record<string, string>>;
  choices: readonly DecisionChoice[];
  labels: { reason: string; reasonPlaceholder: string; pending: string; done: string };
  reasonMaxLength: number;
  /** Fields shown before the reason (a checklist), bound to the same form. */
  fields?: (form: DecisionForm) => ReactNode;
};

export type DecisionForm = ReturnType<typeof useActionForm>;

/**
 * The decision step of a review: a reason box and one button per possible decision
 * (approve, refuse, suspend…). The schema decides when the reason is required; its
 * error appears under the box. On success the page refreshes to show the new state.
 */
export function DecisionPanel({
  schema,
  action,
  target,
  choices,
  labels,
  reasonMaxLength,
  fields,
}: DecisionPanelProps) {
  const router = useRouter();
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const decision = useRef("");
  // The ref is read at submit time; the state only labels the pressed button.
  const [chosen, setChosen] = useState("");
  const [done, setDone] = useState(false);
  const form = useActionForm({
    schema,
    action,
    readValues: (element) => ({ ...readForm(element), ...target, decision: decision.current }),
    onSuccess: () => {
      setDone(true);
      router.refresh();
    },
  });
  return (
    <form {...form.formProps} method="post" className="flex flex-col gap-3">
      {fields?.(form)}
      <div className="flex flex-col gap-1.5 rounded-md bg-muted p-3">
        <label {...form.labelProps("reason")} className="text-sm font-semibold">
          {labels.reason}
        </label>
        <Textarea
          {...form.controlProps("reason")}
          placeholder={labels.reasonPlaceholder}
          maxLength={reasonMaxLength}
          className="min-h-24 bg-card"
        />
        <p {...form.errorProps("reason")} className="text-sm text-destructive empty:hidden">
          {form.fieldError("reason")}
        </p>
      </div>
      <FormAlert message={form.formError} />
      <p role="status" className="text-sm font-semibold text-success empty:hidden">
        {done && !form.pending ? labels.done : null}
      </p>
      <div className="flex flex-wrap gap-2 lg:justify-end">
        {choices.map((choice) => (
          <Button
            key={choice.value}
            {...form.submitProps}
            disabled={!hydrated || form.pending}
            size="md"
            variant={choice.tone === "reject" ? "destructive" : "default"}
            className={cn(choice.tone === "approve" && "bg-success text-success-foreground")}
            onClick={() => {
              decision.current = choice.value;
              setChosen(choice.value);
            }}
          >
            {choice.tone === "reject" ? <XIcon aria-hidden /> : <CheckIcon aria-hidden />}
            {form.pending && chosen === choice.value ? labels.pending : choice.label}
          </Button>
        ))}
      </div>
    </form>
  );
}
