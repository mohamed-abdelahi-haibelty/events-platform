"use client";

import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PRIVACY } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { requestRectificationAction } from "../actions";
import { rectificationRequestSchema } from "../schemas";

/** Asks the team to correct data already sent to organizers. */
export function RectificationForm({
  labels,
}: {
  labels: { details: string; detailsHint: string; submit: string; sent: string };
}) {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const form = useActionForm({
    schema: rectificationRequestSchema,
    action: requestRectificationAction,
    onSuccess: () => {
      setSent(true);
      router.refresh();
    },
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-3" data-testid="rectification-form">
      <FormField form={form} name="details" label={labels.details} hint={labels.detailsHint}>
        <Textarea
          {...form.controlProps("details")}
          rows={4}
          maxLength={PRIVACY.detailsMaxLength}
          required
          dir="auto"
        />
      </FormField>
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} variant="secondary">
        {labels.submit}
      </Button>
      <p role="status" className="text-small text-success empty:hidden">
        {sent ? labels.sent : null}
      </p>
    </form>
  );
}
