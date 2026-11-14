"use client";
import { useState } from "react";
import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VerificationCodeInput } from "@/components/forms/verification-code-input";
import { confirmEmailChangeAction, requestEmailChangeAction } from "../email-actions";
import { requestEmailChangeSchema, verifyEmailChangeSchema } from "../schemas";

export function EmailChangeForm({
  labels,
}: {
  labels: {
    title: string;
    newEmail: string;
    sendCode: string;
    code: string;
    confirm: string;
    hint: string;
    saved: string;
    saving: string;
    change: string;
  };
}) {
  const [newEmail, setNewEmail] = useState<string>();
  const [saved, setSaved] = useState(false);
  const request = useActionForm({
    schema: requestEmailChangeSchema,
    action: requestEmailChangeAction,
    onSuccess: (data) => {
      setNewEmail(data.newEmail);
      setSaved(false);
    },
  });
  const confirm = useActionForm({
    schema: verifyEmailChangeSchema,
    action: confirmEmailChangeAction,
    onSuccess: () => {
      setNewEmail(undefined);
      setSaved(true);
    },
  });
  return (
    <section className="rounded-md bg-card p-4 lg:p-6">
      <h2 className="mb-4 font-display text-h2 font-extrabold">{labels.title}</h2>
      {newEmail ? (
        <form {...confirm.formProps} className="flex flex-col gap-4">
          <p className="text-small text-muted-foreground">{labels.hint}</p>
          <p dir="ltr" className="text-small break-all">
            {newEmail}
          </p>
          <input type="hidden" name="newEmail" value={newEmail} />
          <label {...confirm.labelProps("code")} className="text-small font-semibold">
            {labels.code}
          </label>
          <VerificationCodeInput {...confirm.controlProps("code")} />
          <p {...confirm.errorProps("code")} className="text-small text-destructive">
            {confirm.fieldError("code")}
          </p>
          <FormAlert message={confirm.formError} />
          <Button {...confirm.submitProps}>
            {confirm.pending ? labels.saving : labels.confirm}
          </Button>
          <Button variant="ghost" disabled={confirm.pending} onClick={() => setNewEmail(undefined)}>
            {labels.change}
          </Button>
        </form>
      ) : (
        <form {...request.formProps} className="flex flex-col gap-4">
          <div>
            <label
              {...request.labelProps("newEmail")}
              className="mb-2 block text-small font-semibold"
            >
              {labels.newEmail}
            </label>
            <Input
              {...request.controlProps("newEmail")}
              type="email"
              dir="ltr"
              autoComplete="email"
              required
              maxLength={254}
            />
            <p {...request.errorProps("newEmail")} className="text-small text-destructive">
              {request.fieldError("newEmail")}
            </p>
          </div>
          <FormAlert message={request.formError} />
          <Button {...request.submitProps}>
            {request.pending ? labels.saving : labels.sendCode}
          </Button>
        </form>
      )}
      <p role="status" className="mt-2 text-small text-success empty:hidden">
        {saved ? labels.saved : null}
      </p>
    </section>
  );
}
