"use client";

import { CheckIcon } from "lucide-react";
import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import { seededDetailsSchema } from "../../schemas";
import { saveSeededDetailsAction } from "../../seeded-actions";
import { useTeamCard } from "./use-team-card";
import { SourceFields, type SourceLabels, type SourceValues } from "./source-fields";

/** The source line and the unregistered organizer of an added event (administrators). */
export function SeededDetailsForm({
  eventId,
  initial,
  labels,
}: {
  eventId: string;
  initial: SourceValues;
  labels: { title: string; fields: SourceLabels; save: string; saving: string; saved: string };
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: seededDetailsSchema,
    action: saveSeededDetailsAction,
    onSuccess: () => {
      card.onSaved();
      router.refresh();
    },
  });
  const card = useTeamCard("source", () => form.submit());
  return (
    <form
      {...form.formProps}
      onSubmit={(event) => {
        if (!card.onSubmit) return form.formProps.onSubmit(event);
        event.preventDefault();
        card.onSubmit();
      }}
      onChange={card.onChange}
      aria-labelledby={`${eventId}-source`}
      className="flex flex-col gap-4 rounded-lg bg-card p-4 lg:p-6"
    >
      <h2 id={`${eventId}-source`} className="font-display text-h3">
        {labels.title}
      </h2>
      <input type="hidden" name="eventId" value={eventId} />
      <SourceFields form={form} labels={labels.fields} initial={initial} />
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
