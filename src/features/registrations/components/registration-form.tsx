"use client";

import { WifiOffIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { z } from "zod";

import { FormAlert } from "@/components/forms/form-alert";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { QuestionFields, type ShownQuestion } from "@/components/question-fields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { track } from "@/lib/analytics/track";
import type { ErrorCode } from "@/lib/errors/codes";
import type { ActionResult } from "@/lib/errors/result";
import { useRouter } from "@/lib/i18n/navigation";
import type { SafeAction } from "@/lib/safe-action";

import { buildAnswerSchema } from "../lib/answer-schema";
import type { ConsentField, CustomQuestion } from "../lib/questions";
import { registerSchema } from "../schemas";
import { RegisteredCardContext } from "./registered-card-link";

export type RegisterResult = {
  registrationId: string;
  created: boolean;
  firstRegistration: boolean;
  cardToken: string;
  emailDelayed: boolean;
};

export type RegistrationFormLabels = {
  questionsTitle: string;
  consentTitle: string;
  answers: string;
  fields: Record<ConsentField, string>;
  submit: string;
  pending: string;
  retry: string;
  offline: string;
  conflict: string;
  emailDelayed: string;
};

/** Refusals that end the attempt: the event no longer takes this registration. */
const CLOSING: readonly ErrorCode[] = [
  "EVENT_FULL",
  "REGISTRATION_CLOSED",
  "REGISTRATION_NOT_OPEN",
  "EVENT_CANCELLED",
  "NOT_FOUND",
];

const ANSWER = "answers.";

type Outcome =
  | { kind: "form" }
  | { kind: "done"; emailDelayed: boolean; cardToken: string | null; firstRegistration: boolean }
  | { kind: "closed"; message: string };

/**
 * The registration form: the shared details (`details`), the organizer's questions and
 * what the organizer receives, with the privacy policy to accept before the button
 * works. Sends exactly the field list shown. Outcomes in place: the confirmation
 * (`success`), a refusal that ends the attempt (`closed`, with the way back), the form
 * changed meanwhile (reloads questions and consent list, keeps the answers that still
 * apply, asks again) and no connection (nothing queued; retry).
 */
export function RegistrationForm({
  eventId,
  registered = false,
  questions,
  shown,
  consentFields,
  policyVersion,
  action,
  details,
  acceptLabel,
  success,
  afterRegistration,
  back,
  labels,
}: {
  eventId: string;
  /** Registered moments ago (the page re-rendered after the submit): the confirmation. */
  registered?: boolean;
  /** The questions in use, for checking the answers before sending. */
  questions: CustomQuestion[];
  /** The same questions in the reader's language. */
  shown: ShownQuestion[];
  /** What the organizer receives from the profile (`buildConsentFieldList`). */
  consentFields: ConsentField[];
  policyVersion: string;
  action: SafeAction<RegisterResult>;
  details: ReactNode;
  acceptLabel: ReactNode;
  success: ReactNode;
  afterRegistration?: ReactNode;
  back: ReactNode;
  labels: RegistrationFormLabels;
}) {
  const router = useRouter();
  const [state, setOutcome] = useState<Outcome>({ kind: "form" });
  const outcome: Outcome =
    registered && state.kind === "form"
      ? { kind: "done", emailDelayed: false, cardToken: null, firstRegistration: false }
      : state;
  const [offline, setOffline] = useState(false);
  // Acceptance holds for the list it was given for; a new list must be accepted again.
  const listKey = consentFields.join(",");
  const [acceptedFor, setAcceptedFor] = useState<string | null>(null);
  const accepted = acceptedFor === listKey;
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    track("registration_started", {});
  }, []);
  useEffect(() => {
    if (outcome.kind !== "form") resultRef.current?.focus();
  }, [outcome.kind]);

  const schema = z.object({
    eventId: z.uuid(),
    answers: buildAnswerSchema(questions),
    consent: registerSchema.shape.consent,
  });

  async function send(input: unknown, locale: unknown): Promise<ActionResult<RegisterResult>> {
    let result: ActionResult<RegisterResult>;
    try {
      result = await action(input, locale);
    } catch (error) {
      // Never queued: registering needs the server's answer (capacity, consent).
      if (navigator.onLine) throw error;
      setOffline(true);
      return { ok: false, error: { code: "UNEXPECTED", message: labels.offline } };
    }
    if (result.ok) return result;
    const { code, fields } = result.error;
    if (CLOSING.includes(code)) {
      setOutcome({ kind: "closed", message: result.error.message });
    } else if (code === "CONFLICT" || (code === "VALIDATION_FAILED" && !fields)) {
      // The questions or the field list changed: show the new ones, ask again.
      setAcceptedFor(null);
      router.refresh();
      return { ok: false, error: { code, message: labels.conflict } };
    } else if (code === "PROFILE_INCOMPLETE" || code === "UNAUTHENTICATED") {
      // The page completes the profile first, or sends to sign-in.
      router.refresh();
    }
    return result;
  }

  const form = useActionForm<RegisterResult>({
    schema,
    action: send,
    readValues: (element) => {
      const values = readForm(element);
      const answers = Object.fromEntries(
        Object.entries(values)
          .filter(([name]) => name.startsWith(ANSWER))
          .map(([name, value]) => [name.slice(ANSWER.length), value]),
      );
      return {
        eventId,
        answers,
        consent: { policyVersion: accepted ? policyVersion : "", fields: consentFields },
      };
    },
    onSuccess: (data) =>
      setOutcome({
        kind: "done",
        emailDelayed: data.emailDelayed,
        cardToken: data.cardToken,
        firstRegistration: data.firstRegistration,
      }),
  });

  if (outcome.kind === "done")
    return (
      <div ref={resultRef} tabIndex={-1} className="flex flex-col gap-gutter outline-none">
        <RegisteredCardContext value={outcome.cardToken}>{success}</RegisteredCardContext>
        {outcome.firstRegistration ? afterRegistration : null}
        {outcome.emailDelayed ? (
          <p role="status" className="rounded-md bg-card p-4 text-small font-medium">
            {labels.emailDelayed}
          </p>
        ) : null}
      </div>
    );
  if (outcome.kind === "closed")
    return (
      <div
        ref={resultRef}
        tabIndex={-1}
        data-outcome="closed"
        className="flex flex-col gap-4 rounded-lg bg-card p-tile outline-none"
      >
        <p role="alert" className="font-display text-h3 font-extrabold">
          {outcome.message}
        </p>
        {back}
      </div>
    );

  return (
    <form
      {...form.formProps}
      onSubmit={(event) => {
        event.preventDefault();
        setOffline(false);
        track("registration_submitted", {});
        void form.submit();
      }}
      className="flex flex-col gap-gutter"
    >
      {details}
      {shown.length ? (
        <section aria-labelledby="registration-questions" className="rounded-lg bg-card p-tile">
          <h2 id="registration-questions" className="mb-3 font-display text-h3 font-extrabold">
            {labels.questionsTitle}
          </h2>
          <QuestionFields
            questions={shown}
            wiring={(id) => ({
              control: form.controlProps(`${ANSWER}${id}`),
              error: form.fieldError(`${ANSWER}${id}`),
              errorId: form.errorProps(`${ANSWER}${id}`).id,
            })}
          />
        </section>
      ) : null}
      <section
        aria-labelledby="registration-consent"
        data-consent
        className="flex flex-col gap-3 rounded-lg bg-card p-tile"
      >
        <h2 id="registration-consent" className="font-display text-h3 font-extrabold">
          {labels.consentTitle}
        </h2>
        <ul className="flex flex-col gap-1.5 text-small font-medium">
          {consentFields.map((field) => (
            <li key={field} data-consent-field={field} className="flex items-center gap-2">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-foreground" />
              {labels.fields[field]}
            </li>
          ))}
          {shown.length ? (
            <li className="flex items-center gap-2">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-foreground" />
              {labels.answers}
            </li>
          ) : null}
        </ul>
        <label className="flex items-start gap-3 pt-1 text-small font-medium">
          <Checkbox
            checked={accepted}
            onCheckedChange={(checked) => setAcceptedFor(checked ? listKey : null)}
            className="mt-0.5"
          />
          <span>{acceptLabel}</span>
        </label>
      </section>
      {offline ? (
        <p
          role="status"
          className="flex items-start gap-2.5 rounded-md bg-warning px-3.5 py-3 text-small font-medium text-warning-foreground"
        >
          <WifiOffIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
          {labels.offline}
        </p>
      ) : (
        <FormAlert message={form.formError} />
      )}
      <Button {...form.submitProps} disabled={form.pending || !accepted} width="full">
        {form.pending ? labels.pending : offline ? labels.retry : labels.submit}
      </Button>
    </form>
  );
}
