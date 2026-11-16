"use client";

import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { type AttachedDocument, DocumentUploader } from "@/components/media/document-uploader";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CLAIMS } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { submitClaimAction } from "../actions";
import { submitClaimSchema } from "../schemas";

type Labels = {
  organization: string;
  organizationValue: string;
  message: string;
  messageHint: string;
  evidence: string;
  evidenceHint: string;
  submit: string;
  sending: string;
};

/** The claim of one event: the organization (read only), a message and optional evidence. */
export function ClaimForm({ eventId, labels }: { eventId: string; labels: Labels }) {
  const router = useRouter();
  const [evidence, setEvidence] = useState<AttachedDocument[]>([]);
  const form = useActionForm({
    schema: submitClaimSchema,
    action: submitClaimAction,
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4 rounded-lg bg-card p-4 lg:p-6">
      <input type="hidden" name="eventId" value={eventId} />
      <div>
        <p className="mb-1.5 text-small font-semibold">{labels.organization}</p>
        <p className="flex min-h-11 items-center rounded-md bg-muted px-3 font-medium" dir="auto">
          {labels.organizationValue}
        </p>
      </div>
      <FormField form={form} name="message" label={labels.message} hint={labels.messageHint}>
        <Textarea
          {...form.controlProps("message")}
          minLength={CLAIMS.messageMinLength}
          maxLength={CLAIMS.messageMaxLength}
          rows={4}
          required
        />
      </FormField>
      <DocumentUploader
        label={labels.evidence}
        hint={labels.evidenceHint}
        value={evidence}
        onChange={setEvidence}
        max={1}
        name="evidencePublicId"
      />
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} width="full">
        <CheckIcon aria-hidden />
        {form.pending ? labels.sending : labels.submit}
      </Button>
    </form>
  );
}
