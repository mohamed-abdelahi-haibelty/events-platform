"use client";

import { SendIcon } from "lucide-react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { OPTIONS } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { requestOptionAction } from "../actions";
import type { PaidOption } from "../lib/status";
import { requestOptionSchema } from "../schemas";

/** Asks the agency for a quote, with an optional note (expected attendance, dates). */
export function RequestOptionForm({
  eventId,
  option,
  labels,
}: {
  eventId: string;
  option: PaidOption;
  labels: { note: string; noteHint: string; submit: string; sending: string };
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: requestOptionSchema,
    action: requestOptionAction,
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-3">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="option" value={option} />
      <FormField form={form} name="note" label={labels.note} hint={labels.noteHint}>
        <Textarea
          {...form.controlProps("note")}
          maxLength={OPTIONS.requestNoteMaxLength}
          rows={3}
          className="bg-card"
        />
      </FormField>
      <FormAlert message={form.formError} />
      <Button
        {...form.submitProps}
        width="full"
        className="lg:h-11 lg:w-auto lg:self-start lg:px-4 lg:font-sans lg:text-sm lg:font-bold"
      >
        <SendIcon aria-hidden className="rtl:-scale-x-100" />
        {form.pending ? labels.sending : labels.submit}
      </Button>
    </form>
  );
}
