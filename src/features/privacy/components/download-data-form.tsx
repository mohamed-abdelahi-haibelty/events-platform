"use client";

import { DownloadIcon } from "lucide-react";
import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { VerificationCodeInput } from "@/components/forms/verification-code-input";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";

import { confirmDataDownloadAction, requestPrivacyCodeAction } from "../actions";
import { freshCodeRequestSchema, freshCodeSchema } from "../schemas";

const EXPORT_PATH = "/api/privacy/export";

/**
 * Download in three steps: get a code, enter it, then take the JSON or the HTML summary
 * (the download route accepts them for ten minutes).
 */
export function DownloadDataForm({
  labels,
}: {
  labels: {
    sendCode: string;
    codeSent: string;
    code: string;
    confirm: string;
    ready: string;
    json: string;
    html: string;
    again: string;
  };
}) {
  const [step, setStep] = useState<"start" | "code" | "ready">("start");
  const request = useActionForm({
    schema: freshCodeRequestSchema,
    action: requestPrivacyCodeAction,
    onSuccess: () => setStep("code"),
  });
  const confirm = useActionForm({
    schema: freshCodeSchema,
    action: confirmDataDownloadAction,
    onSuccess: () => setStep("ready"),
  });

  if (step === "ready")
    return (
      <div className="flex flex-col gap-3" data-testid="download-ready">
        <p role="status" className="text-small text-success">
          {labels.ready}
        </p>
        <a
          href={`${EXPORT_PATH}?format=json`}
          download
          className={buttonVariants({ variant: "default" })}
        >
          <DownloadIcon aria-hidden className="size-4" />
          {labels.json}
        </a>
        <a
          href={`${EXPORT_PATH}?format=html`}
          download
          className={buttonVariants({ variant: "secondary" })}
        >
          <DownloadIcon aria-hidden className="size-4" />
          {labels.html}
        </a>
        <Button variant="ghost" onClick={() => setStep("start")}>
          {labels.again}
        </Button>
      </div>
    );

  if (step === "code")
    return (
      <form {...confirm.formProps} className="flex flex-col gap-3" data-testid="download-code">
        <p className="text-small text-muted-foreground">{labels.codeSent}</p>
        <label {...confirm.labelProps("code")} className="text-small font-semibold">
          {labels.code}
        </label>
        <VerificationCodeInput {...confirm.controlProps("code")} />
        <p {...confirm.errorProps("code")} className="text-small text-destructive">
          {confirm.fieldError("code")}
        </p>
        <FormAlert message={confirm.formError} />
        <Button {...confirm.submitProps}>{labels.confirm}</Button>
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
