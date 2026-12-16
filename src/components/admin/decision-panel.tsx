"use client";

import { ArrowRightIcon, CheckIcon, XIcon } from "lucide-react";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { z } from "zod";

import { FormAlert } from "@/components/forms/form-alert";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Link, useRouter, type Href } from "@/lib/i18n/navigation";
import type { SafeAction } from "@/lib/safe-action";

export type DecisionChoice = {
  /** Sent as `decision`. */
  value: string;
  label: string;
  /** approve: primary; reject: destructive; neutral: secondary (a change of rights, not a verdict). */
  tone: "approve" | "reject" | "neutral";
  /**
   * A decision that needs a reason and cannot be taken back: choosing it opens a
   * confirmation step with its consequence and the reason box, then a second press.
   */
  confirm?: { title: string; consequence: string } | undefined;
  /** With `confirm`: the button that opens the step is secondary, not the page's main one. */
  quiet?: boolean;
};

export type DecisionLabels = {
  reason: string;
  reasonPlaceholder: string;
  /** Stays under the reason box: who reads it, how long it must be. */
  reasonHint?: string;
  pending: string;
  done: string;
  /** Shown instead of the generic message when the reason is left empty (confirmation step). */
  reasonMissing?: string;
  /** "Retour", leaving the confirmation step. */
  back?: string;
};

type DecisionPanelProps = {
  schema: z.ZodType;
  action: SafeAction<unknown>;
  /** Identifies the reviewed item (`{ organizerId: "…" }`), sent with every decision. */
  target: Readonly<Record<string, string>>;
  choices: readonly DecisionChoice[];
  labels: DecisionLabels;
  reasonMaxLength: number;
  /** After a decision: the next item waiting in the same queue ("Demande suivante"). */
  next?: { href: Href; label: string } | null;
  /** Called after a decision; by default the page refreshes to show the new state. */
  onDone?: (decision: string) => void;
  /** Fields shown before the reason (a checklist), bound to the same form. */
  fields?: (form: DecisionForm) => ReactNode;
};

export type DecisionForm = ReturnType<typeof useActionForm>;

function variantOf(tone: DecisionChoice["tone"]) {
  switch (tone) {
    case "approve":
      return "default";
    case "reject":
      return "destructive";
    case "neutral":
      return "secondary";
    default: {
      const unknown: never = tone;
      return unknown;
    }
  }
}

function ToneIcon({ tone }: { tone: DecisionChoice["tone"] }) {
  if (tone === "neutral") return null;
  return tone === "reject" ? <XIcon aria-hidden /> : <CheckIcon aria-hidden />;
}

/**
 * The decision step of a review: one button per possible decision (approve, refuse,
 * suspend…). Without confirmations, a reason box sits above the buttons and the schema
 * decides when it is required. A choice with `confirm` opens a second step instead: its
 * consequence, the reason box, and the button again, so nothing irreversible happens on
 * one press. On success the page refreshes to show the new state.
 */
export function DecisionPanel({
  schema,
  action,
  target,
  choices,
  labels,
  reasonMaxLength,
  fields,
  next = null,
  onDone,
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
  const [confirming, setConfirming] = useState<DecisionChoice | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [done, setDone] = useState(false);
  const form = useActionForm({
    schema,
    action,
    readValues: (element) => ({ ...readForm(element), ...target, decision: decision.current }),
    onSuccess: () => {
      setDone(true);
      setConfirming(null);
      setReasonText("");
      if (onDone) onDone(decision.current);
      else router.refresh();
    },
  });
  const twoStep = choices.some((choice) => choice.confirm);
  const reasonError =
    form.fieldError("reason") && twoStep && !reasonText.trim() && labels.reasonMissing
      ? labels.reasonMissing
      : form.fieldError("reason");
  const reasonBox = (
    <div className="flex flex-col gap-1.5 rounded-md bg-muted p-3">
      <label {...form.labelProps("reason")} className="text-sm font-semibold">
        {labels.reason}
      </label>
      <Textarea
        {...form.controlProps("reason")}
        placeholder={labels.reasonPlaceholder}
        maxLength={reasonMaxLength}
        className="min-h-24 bg-card"
        autoFocus={confirming !== null}
        onChange={(event) => setReasonText(event.target.value)}
      />
      {labels.reasonHint ? (
        <p className="text-small text-muted-foreground">{labels.reasonHint}</p>
      ) : null}
      <p {...form.errorProps("reason")} className="text-sm text-destructive empty:hidden">
        {reasonError}
      </p>
    </div>
  );
  const submitButton = (choice: DecisionChoice) => (
    <Button
      key={choice.value}
      {...form.submitProps}
      disabled={!hydrated || form.pending}
      size="md"
      variant={variantOf(choice.tone)}
      onClick={() => {
        decision.current = choice.value;
        setChosen(choice.value);
      }}
    >
      <ToneIcon tone={choice.tone} />
      {form.pending && chosen === choice.value ? labels.pending : choice.label}
    </Button>
  );
  return (
    <form {...form.formProps} method="post" className="flex flex-col gap-3">
      {confirming?.confirm ? (
        <div className="flex flex-col gap-3 rounded-md border-2 border-destructive/40 p-3">
          <div className="flex flex-col gap-1">
            <p className="text-body font-bold" dir="auto">
              {confirming.confirm.title}
            </p>
            <p className="text-sm text-muted-foreground">{confirming.confirm.consequence}</p>
          </div>
          {reasonBox}
          <FormAlert message={form.formError} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="md"
              variant="secondary"
              disabled={form.pending}
              onClick={() => {
                setConfirming(null);
                setReasonText("");
              }}
            >
              {labels.back}
            </Button>
            {submitButton(confirming)}
          </div>
        </div>
      ) : (
        <>
          {fields?.(form)}
          {twoStep ? null : reasonBox}
          <FormAlert message={form.formError} />
          <p role="status" className="text-sm font-semibold text-success empty:hidden">
            {done && !form.pending ? labels.done : null}
          </p>
          {done && !form.pending && next ? (
            <Link
              href={next.href}
              className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
            >
              {next.label}
              <ArrowRightIcon aria-hidden className="size-4 rtl:-scale-x-100" />
            </Link>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {choices.map((choice) =>
              choice.confirm ? (
                <Button
                  key={choice.value}
                  type="button"
                  size="md"
                  variant={choice.quiet ? "secondary" : variantOf(choice.tone)}
                  disabled={!hydrated || form.pending}
                  onClick={() => setConfirming(choice)}
                >
                  {choice.quiet ? null : <ToneIcon tone={choice.tone} />}
                  {choice.label}
                </Button>
              ) : (
                submitButton(choice)
              ),
            )}
          </div>
        </>
      )}
    </form>
  );
}
