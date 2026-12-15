"use client";

import { useActionForm } from "@/components/forms/use-action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { useRouter } from "@/lib/i18n/navigation";

import { organizerOptionDecisionAction } from "../actions";
import { organizerOptionDecisionSchema } from "../schemas";

/** The organizer withdraws a request the agency has not activated yet: a quiet link. */
export function OptionCancelButton({
  eventId,
  requestId,
  labels,
  name,
}: {
  eventId: string;
  requestId: string;
  labels: { cancel: string; cancelling: string };
  /** A fuller accessible name, where several requests are listed. */
  name?: string;
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: organizerOptionDecisionSchema,
    action: organizerOptionDecisionAction,
    readValues: () => ({ eventId, requestId, decision: "cancel" }),
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-1.5">
      <FormAlert message={form.formError} />
      <button
        {...form.submitProps}
        aria-label={form.pending ? undefined : name}
        className="inline-flex min-h-11 w-fit items-center rounded-sm text-small font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
      >
        {form.pending ? labels.cancelling : labels.cancel}
      </button>
    </form>
  );
}
