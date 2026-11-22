"use client";

import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { VerificationCodeInput } from "@/components/forms/verification-code-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

import { requestAccountDeletionAction, requestPrivacyCodeAction } from "../actions";
import { accountDeletionSchema, freshCodeRequestSchema } from "../schemas";

/**
 * Deletion after a fresh code and an explicit confirmation. On success the account is
 * deactivated and the action sends this browser, signed out, to the public
 * confirmation; for an organizer with upcoming events the request waits for the team.
 */
export function DeleteAccountForm({
  labels,
}: {
  labels: {
    sendCode: string;
    codeSent: string;
    code: string;
    confirmLabel: string;
    submit: string;
    flagged: string;
  };
}) {
  const [step, setStep] = useState<"start" | "code" | "flagged">("start");
  const request = useActionForm({
    schema: freshCodeRequestSchema,
    action: requestPrivacyCodeAction,
    onSuccess: () => setStep("code"),
  });
  const remove = useActionForm({
    schema: accountDeletionSchema,
    action: requestAccountDeletionAction,
    onSuccess: () => setStep("flagged"),
  });

  if (step === "flagged")
    return (
      <p role="status" className="text-small font-semibold" data-testid="deletion-requested">
        {labels.flagged}
      </p>
    );

  if (step === "code")
    return (
      <form {...remove.formProps} className="flex flex-col gap-3" data-testid="deletion-code">
        <p className="text-small text-muted-foreground">{labels.codeSent}</p>
        <label {...remove.labelProps("code")} className="text-small font-semibold">
          {labels.code}
        </label>
        <VerificationCodeInput {...remove.controlProps("code")} />
        <p {...remove.errorProps("code")} className="text-small text-destructive">
          {remove.fieldError("code")}
        </p>
        <label className="flex min-h-11 items-center gap-3 text-small">
          <Checkbox name="confirm" required />
          <span>{labels.confirmLabel}</span>
        </label>
        <p {...remove.errorProps("confirm")} className="text-small text-destructive">
          {remove.fieldError("confirm")}
        </p>
        <FormAlert message={remove.formError} />
        <Button {...remove.submitProps} variant="destructive">
          {labels.submit}
        </Button>
      </form>
    );

  return (
    <form {...request.formProps} className="flex flex-col gap-3">
      <FormAlert message={request.formError} />
      <Button {...request.submitProps} variant="secondary">
        {labels.sendCode}
      </Button>
    </form>
  );
}
