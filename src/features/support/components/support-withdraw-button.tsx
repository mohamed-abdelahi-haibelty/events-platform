"use client";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { useRouter } from "@/lib/i18n/navigation";

import { withdrawSupportRequestAction } from "../actions";
import { supportWithdrawSchema } from "../schemas";

/** The organizer no longer needs the call: a quiet link, until the agency has called. */
export function SupportWithdrawButton({
  requestId,
  labels,
}: {
  requestId: string;
  labels: { cancel: string; cancelling: string; name: string };
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: supportWithdrawSchema,
    action: withdrawSupportRequestAction,
    readValues: () => ({ requestId }),
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-1.5">
      <FormAlert message={form.formError} />
      <button
        {...form.submitProps}
        aria-label={form.pending ? undefined : labels.name}
        className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-sm text-small font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
      >
        {form.pending ? labels.cancelling : labels.cancel}
      </button>
    </form>
  );
}
