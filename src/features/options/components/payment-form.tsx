"use client";

import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { DateField } from "@/components/date-field";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { type AttachedDocument, DocumentUploader } from "@/components/media/document-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OPTIONS, type Locale } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { recordPaymentAction } from "../actions";
import { recordPaymentSchema } from "../schemas";

type Labels = {
  paymentDate: string;
  chooseDate: string;
  method: string;
  methodHint: string;
  invoiceNumber: string;
  invoiceNumberHint: string;
  invoiceFile: string;
  invoiceFileHint: string;
  activate: string;
  activateHint: string;
  submit: string;
  sending: string;
  done: string;
};

/**
 * Records the offline payment: date, method, the agency's invoice number (required) and
 * the invoice file if there is one (a private document). Activation can follow at once.
 */
export function PaymentForm({
  requestId,
  today,
  locale,
  labels,
}: {
  requestId: string;
  /** Default payment date (ISO), read on the server. */
  today: string;
  locale: Locale;
  labels: Labels;
}) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [invoice, setInvoice] = useState<AttachedDocument[]>([]);
  const form = useActionForm({
    schema: recordPaymentSchema,
    action: recordPaymentAction,
    onSuccess: () => {
      setDone(true);
      router.refresh();
    },
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-3" data-testid="payment-form">
      <input type="hidden" name="requestId" value={requestId} />
      <FormField form={form} name="paymentDate" label={labels.paymentDate}>
        <DateField
          id={form.controlProps("paymentDate").id}
          name="paymentDate"
          controlProps={form.controlProps("paymentDate")}
          defaultValue={today}
          locale={locale}
          placeholder={labels.chooseDate}
        />
      </FormField>
      <FormField form={form} name="method" label={labels.method} hint={labels.methodHint}>
        <Input
          {...form.controlProps("method")}
          maxLength={OPTIONS.paymentMethodMaxLength}
          required
        />
      </FormField>
      <FormField
        form={form}
        name="invoiceNumber"
        label={labels.invoiceNumber}
        hint={labels.invoiceNumberHint}
      >
        <Input
          {...form.controlProps("invoiceNumber")}
          maxLength={OPTIONS.invoiceNumberMaxLength}
          dir="ltr"
          required
        />
      </FormField>
      <DocumentUploader
        label={labels.invoiceFile}
        hint={labels.invoiceFileHint}
        value={invoice}
        onChange={setInvoice}
        max={1}
        name="invoicePublicId"
      />
      <label className="flex min-h-11 items-start gap-3 rounded-md bg-muted px-3 py-2 text-sm">
        <input
          {...form.controlProps("activate")}
          type="checkbox"
          defaultChecked
          className="mt-0.5 size-6 shrink-0 accent-success"
        />
        <span className="flex flex-col gap-0.5">
          <span className="font-semibold">{labels.activate}</span>
          <span className="text-muted-foreground">{labels.activateHint}</span>
        </span>
      </label>
      <FormAlert message={form.formError} />
      <p role="status" className="text-sm font-semibold text-success empty:hidden">
        {done && !form.pending ? labels.done : null}
      </p>
      <Button {...form.submitProps} size="md" className="bg-success text-success-foreground">
        <CheckIcon aria-hidden />
        {form.pending ? labels.sending : labels.submit}
      </Button>
    </form>
  );
}
