"use client";

import { CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { FormSelect } from "@/components/form-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { REGISTRATION_QUESTIONS } from "@/lib/config";
import { cn } from "@/lib/utils";

/** A question as shown to a participant: text already in the reader's language. */
export type ShownQuestion = {
  id: string;
  kind: "short_text" | "long_text" | "single_choice" | "multiple_choice";
  label: string;
  helpText: string;
  options: { id: string; label: string }[];
  isRequired: boolean;
};

/** A form's wiring of one answer: `useActionForm().controlProps(name)` and its error. */
export type AnswerControl = {
  control: {
    name: string;
    id: string;
    "data-field"?: string;
    "aria-invalid"?: boolean | undefined;
    "aria-describedby"?: string | undefined;
  };
  error?: string | undefined;
  errorId?: string | undefined;
};

/** Ids joined with the help text's id, for `aria-describedby`. */
const describedBy = (...ids: (string | undefined)[]) => ids.filter(Boolean).join(" ") || undefined;

function MultipleChoice({
  question,
  wiring,
  helpId,
}: {
  question: ShownQuestion;
  wiring: AnswerControl;
  helpId: string | undefined;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const { control } = wiring;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {question.options.map((option, index) => (
          <label
            key={option.id}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-muted px-4 text-small font-semibold has-checked:bg-brand-lime has-focus-visible:ring-2 has-focus-visible:ring-ring"
          >
            <input
              type="checkbox"
              className="peer sr-only"
              checked={chosen.includes(option.id)}
              // The first box carries the field's id, so the error moves focus here.
              {...(index === 0
                ? {
                    id: control.id,
                    "data-field": control["data-field"],
                    "aria-invalid": control["aria-invalid"],
                  }
                : {})}
              aria-describedby={describedBy(helpId, control["aria-describedby"])}
              onChange={(event) =>
                setChosen((current) =>
                  event.target.checked
                    ? question.options
                        .map((entry) => entry.id)
                        .filter((id) => id === option.id || current.includes(id))
                    : current.filter((id) => id !== option.id),
                )
              }
            />
            <CheckIcon aria-hidden className="hidden size-4 peer-checked:block" />
            {option.label}
          </label>
        ))}
      </div>
      {/* Posted as option ids joined by commas (what the answer schema reads). */}
      <input type="hidden" name={control.name} value={chosen.join(",")} />
    </>
  );
}

/**
 * The organizer's questions as a participant answers them: short and long text, a
 * list (one choice) and multiple choice, each with its label, required mark, help and
 * error. Used by the editor's preview, and by the registration and walk-in forms.
 * Without `wiring`, fields are unnamed (a preview submits nothing).
 */
export function QuestionFields({
  questions,
  wiring,
  columns = false,
}: {
  questions: readonly ShownQuestion[];
  wiring?: (questionId: string) => AnswerControl;
  /** From `lg`, short answers and choice lists sit two by two; long ones span the row. */
  columns?: boolean;
}) {
  const t = useTranslations("questionFields");
  const prefix = useId();
  return (
    <div className={cn("flex flex-col gap-4", columns && "lg:grid lg:grid-cols-2 lg:gap-x-4")}>
      {questions.map((question) => {
        const own = wiring?.(question.id) ?? {
          control: { name: "", id: `${prefix}-${question.id}` },
        };
        const { control } = own;
        const helpId = question.helpText ? `${control.id}-help` : undefined;
        const describe = describedBy(helpId, control["aria-describedby"]);
        const isChoices = question.kind === "multiple_choice";
        const Label = isChoices ? "legend" : "label";
        const body = (
          <>
            <Label
              {...(isChoices ? {} : { htmlFor: control.id })}
              className="mb-1.5 block text-small font-semibold"
            >
              {question.label}
              {question.isRequired ? (
                <span aria-hidden className="ms-1 text-destructive after:content-['*']" />
              ) : (
                <span className="ms-1 font-normal text-muted-foreground">{t("optional")}</span>
              )}
              {question.isRequired ? <span className="sr-only">{t("required")}</span> : null}
            </Label>
            {question.kind === "short_text" ? (
              <Input
                {...control}
                aria-describedby={describe}
                required={question.isRequired}
                maxLength={REGISTRATION_QUESTIONS.shortAnswerMaxLength}
              />
            ) : question.kind === "long_text" ? (
              <Textarea
                {...control}
                aria-describedby={describe}
                required={question.isRequired}
                rows={4}
                maxLength={REGISTRATION_QUESTIONS.longAnswerMaxLength}
              />
            ) : question.kind === "single_choice" ? (
              <FormSelect
                control={{ ...control, "aria-describedby": describe }}
                options={question.options.map((option) => ({
                  value: option.id,
                  label: option.label,
                }))}
                placeholder={t("choose")}
                required={question.isRequired}
              />
            ) : (
              <MultipleChoice question={question} wiring={own} helpId={helpId} />
            )}
            {question.helpText ? (
              <p id={helpId} className="mt-1 text-small text-muted-foreground">
                {question.helpText}
              </p>
            ) : null}
            <p id={own.errorId} className="mt-1 text-small text-destructive empty:hidden">
              {own.error}
            </p>
          </>
        );
        const span = columns && (isChoices || question.kind === "long_text") && "lg:col-span-2";
        return isChoices ? (
          <fieldset key={question.id} className={cn("min-w-0", span)}>
            {body}
          </fieldset>
        ) : (
          <div key={question.id} className={cn("min-w-0", span)}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
