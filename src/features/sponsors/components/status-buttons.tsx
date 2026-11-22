"use client";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/lib/i18n/navigation";

import { updateSponsorInquiryStatusAction } from "../actions";
import { inquiryStatusChangeSchema, type InquiryStatus } from "../schemas";

function StatusButton({
  inquiryId,
  status,
  label,
}: {
  inquiryId: string;
  status: InquiryStatus;
  label: string;
}) {
  const router = useRouter();
  const form = useActionForm({
    action: updateSponsorInquiryStatusAction,
    schema: inquiryStatusChangeSchema,
    readValues: () => ({ inquiryId, status }),
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="grid gap-2">
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} variant="secondary" size="md">
        {label}
      </Button>
    </form>
  );
}

/** "Mark as" buttons: every status other than the current one. */
export function StatusButtons({
  inquiryId,
  current,
  labels,
}: {
  inquiryId: string;
  current: InquiryStatus;
  labels: Record<InquiryStatus, string>;
}) {
  const others = (Object.keys(labels) as InquiryStatus[]).filter((status) => status !== current);
  return (
    <div className="flex flex-wrap gap-2">
      {others.map((status) => (
        <StatusButton key={status} inquiryId={inquiryId} status={status} label={labels[status]} />
      ))}
    </div>
  );
}
