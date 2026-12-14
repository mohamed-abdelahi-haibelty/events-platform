"use client";

import { CheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { QuestionFields, type ShownQuestion } from "@/components/question-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildAnswerSchema } from "@/features/registrations/lib/answer-schema";
import type { CustomQuestion } from "@/features/registrations/lib/questions";
import { useRouter } from "@/lib/i18n/navigation";

import { walkInAction } from "../actions";
import { walkInPrefill } from "../lib/door";
import { walkInSchema } from "../schemas";
import { useDoorLoop } from "./door-loop";

const ANSWER = "answers.";

/** Puts a value in an uncontrolled text field; returns the field, or null. */
function fillField(field: unknown, value: string) {
  if (!(field instanceof HTMLInputElement)) return null;
  field.value = value;
  return field;
}
const subscribe = () => () => undefined;

/**
 * The walk-in form: names, optional phone and email, the event's required questions.
 * One submit registers the person and marks them present for the selected day. The
 * attempt keeps its UUID until it succeeds, so a retry after a lost answer never
 * registers the person twice. A search that found nobody can fill the names (or the
 * phone) in and bring the form into view.
 */
export function WalkInForm({
  eventId,
  eventDayId,
  override,
  questions,
  shown,
}: {
  eventId: string;
  eventDayId: string;
  override: boolean;
  questions: CustomQuestion[];
  shown: ShownQuestion[];
}) {
  const t = useTranslations("checkIn.walkIn");
  const router = useRouter();
  const attempt = useRef<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const loop = useDoorLoop();
  // Before hydration a submit would be a plain GET carrying the names in the address.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  const form = useActionForm<{ registrationId: string; checkInId: string }>({
    schema: walkInSchema.extend({ answers: buildAnswerSchema(questions) }),
    action: walkInAction,
    readValues: (element) => {
      const values = readForm(element);
      attempt.current ??= crypto.randomUUID();
      return {
        eventId,
        eventDayId,
        override,
        clientUuid: attempt.current,
        firstName: values.firstName,
        lastName: values.lastName,
        phone: values.phone,
        email: values.email,
        answers: Object.fromEntries(
          Object.entries(values)
            .filter(([name]) => name.startsWith(ANSWER))
            .map(([name, value]) => [name.slice(ANSWER.length), value]),
        ),
      };
    },
    onSuccess: () => {
      const element = form.formProps.ref.current;
      const values = element ? readForm(element) : {};
      const name = [values.firstName, values.lastName].filter((part) => typeof part === "string");
      setDone(t("done", { name: name.join(" ").trim() }));
      attempt.current = null;
      element?.reset();
      element?.querySelector<HTMLInputElement>("input")?.focus();
      router.refresh();
    },
  });

  useEffect(() => {
    if (!loop) return;
    const fill = (q: string) => {
      const element = form.formProps.ref.current;
      if (!element) return;
      const fields = ["firstName", "lastName", "phone"] as const;
      const values = walkInPrefill(q);
      const inputs = fields.map((name) =>
        fillField(element.elements.namedItem(name), values[name]),
      );
      setDone(null);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      element.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      inputs.find((input) => input && !input.value)?.focus({ preventScroll: true });
    };
    return loop.register("prefill", fill);
  });

  return (
    <form
      {...form.formProps}
      onSubmit={(event) => {
        setDone(null);
        form.formProps.onSubmit(event);
      }}
      className="flex flex-col gap-3"
      data-testid="walk-in-form"
    >
      <div className="grid grid-cols-1 gap-2.5 min-[22rem]:grid-cols-2">
        <FormField form={form} name="firstName" label={t("firstName")}>
          <Input {...form.controlProps("firstName")} autoComplete="off" required />
        </FormField>
        <FormField form={form} name="lastName" label={t("lastName")}>
          <Input {...form.controlProps("lastName")} autoComplete="off" required />
        </FormField>
      </div>
      <FormField form={form} name="phone" label={t("phone")}>
        <Input
          {...form.controlProps("phone")}
          type="tel"
          inputMode="tel"
          dir="ltr"
          autoComplete="off"
        />
      </FormField>
      <FormField form={form} name="email" label={t("email")}>
        <Input
          {...form.controlProps("email")}
          type="email"
          dir="ltr"
          autoComplete="off"
          placeholder={t("emailPlaceholder")}
        />
      </FormField>
      {shown.length ? (
        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-1.5 text-small font-semibold">{t("questions")}</legend>
          <QuestionFields
            questions={shown}
            wiring={(id) => ({
              control: form.controlProps(`${ANSWER}${id}`),
              error: form.fieldError(`${ANSWER}${id}`),
              errorId: form.errorProps(`${ANSWER}${id}`).id,
            })}
          />
        </fieldset>
      ) : null}
      <p className="text-xs font-medium">{t("consent")}</p>
      <FormAlert message={form.formError} />
      <Button
        {...form.submitProps}
        disabled={form.submitProps.disabled || !hydrated}
        size="md"
        width="full"
        aria-busy={form.pending || undefined}
      >
        <CheckIcon aria-hidden />
        {form.pending ? t("pending") : t("submit")}
      </Button>
      {done ? (
        <p role="status" className="rounded-md bg-card p-3 text-small font-semibold">
          {done}
        </p>
      ) : null}
    </form>
  );
}
