"use client";

import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRouter } from "@/lib/i18n/navigation";

import { eventButtonSchema } from "../../button-schemas";
import type { CtaMode, CtaSettings } from "../../lib/cta-settings";
import { setEventButtonAction } from "../../seeded-actions";
import { useTeamCard } from "./use-team-card";

const MODES: readonly CtaMode[] = ["register", "external_link", "contact", "none"];

export type EventButtonLabels = {
  title: string;
  hint: string;
  modes: Record<CtaMode, string>;
  modeHints: Record<CtaMode, string>;
  ctaUrl: string;
  contactEmail: string;
  contactPhone: string;
  contactHint: string;
  save: string;
  saving: string;
  saved: string;
};

/**
 * What the event page's main button does, on any event (administrators): register,
 * visit a website, contact the organizer, or nothing. The mode decides which details
 * are asked for; each change is audited.
 */
export function EventButtonForm({
  eventId,
  initial,
  labels,
  note,
}: {
  eventId: string;
  initial: CtaSettings;
  labels: EventButtonLabels;
  /** Shown under the choices (how registrations of an added event are handled). */
  note?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<CtaMode>(initial.ctaMode);
  const form = useActionForm({
    schema: eventButtonSchema,
    action: setEventButtonAction,
    onSuccess: () => {
      card.onSaved();
      router.refresh();
    },
  });
  const card = useTeamCard("button", () => form.submit());
  return (
    <form
      {...form.formProps}
      onSubmit={(event) => {
        if (!card.onSubmit) return form.formProps.onSubmit(event);
        event.preventDefault();
        card.onSubmit();
      }}
      onChange={card.onChange}
      className="flex flex-col gap-4 rounded-lg bg-card p-4 lg:p-6"
    >
      <input type="hidden" name="eventId" value={eventId} />
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-1 font-display text-h3">{labels.title}</legend>
        <p className="text-small text-muted-foreground">{labels.hint}</p>
        <div className="grid gap-2">
          {MODES.map((value) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md bg-muted p-3 text-small has-checked:outline-2 has-checked:outline-primary has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input
                type="radio"
                name="ctaMode"
                value={value}
                checked={mode === value}
                onChange={() => setMode(value)}
                className="mt-0.5 size-5 shrink-0 accent-primary"
              />
              <span className="flex flex-col gap-0.5">
                <span className="font-semibold">{labels.modes[value]}</span>
                <span className="text-muted-foreground">{labels.modeHints[value]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {mode === "external_link" ? (
        <FormField form={form} name="ctaUrl" label={labels.ctaUrl}>
          <Input
            {...form.controlProps("ctaUrl")}
            defaultValue={initial.ctaUrl ?? ""}
            type="url"
            dir="ltr"
            inputMode="url"
            required
          />
        </FormField>
      ) : null}
      {mode === "contact" ? (
        <div className="grid gap-4">
          <FormField
            form={form}
            name="contactEmail"
            label={labels.contactEmail}
            hint={labels.contactHint}
          >
            <Input
              {...form.controlProps("contactEmail")}
              defaultValue={initial.contactEmail ?? ""}
              type="email"
              dir="ltr"
              autoComplete="off"
            />
          </FormField>
          <FormField form={form} name="contactPhone" label={labels.contactPhone}>
            <Input
              {...form.controlProps("contactPhone")}
              defaultValue={initial.contactPhone ?? ""}
              type="tel"
              dir="ltr"
              autoComplete="off"
            />
          </FormField>
        </div>
      ) : null}
      {note && mode === "register" ? (
        <p className="rounded-md bg-brand-sky p-3 text-small font-medium">{note}</p>
      ) : null}
      <FormAlert message={form.formError} />
      {card.alone ? (
        <>
          <p role="status" className="text-small font-semibold text-success empty:hidden">
            {card.saved ? labels.saved : ""}
          </p>
          <Button {...form.submitProps} variant="secondary" className="lg:self-start">
            <CheckIcon aria-hidden />
            {form.pending ? labels.saving : labels.save}
          </Button>
        </>
      ) : null}
    </form>
  );
}
