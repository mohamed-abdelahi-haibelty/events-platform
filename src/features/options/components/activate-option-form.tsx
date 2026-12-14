"use client";

import { CheckIcon } from "lucide-react";
import { useState } from "react";

import { DateField } from "@/components/date-field";
import { FormSelect } from "@/components/form-select";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { type AttachedDocument, DocumentUploader } from "@/components/media/document-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OPTIONS, type Locale } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { activateOptionAction } from "../actions";
import { activateOptionSchema } from "../schemas";

type Labels = {
  amount: string;
  amountHint: string;
  currency: string;
  date: string;
  chooseDate: string;
  method: string;
  methodHint: string;
  invoiceNumber: string;
  invoiceNumberHint: string;
  invoiceFile: string;
  invoiceFileHint: string;
  submit: string;
  sending: string;
  done: string;
};

/**
 * Activates the option once the price is agreed with the organizer (by phone, offline).
 * The deal is recorded when the administrator has it: amount, payment date and method,
 * the agency's invoice number and file. None of it is required.
 */
export function ActivateOptionForm({
  requestId,
  locale,
  labels,
}: {
  requestId: string;
  locale: Locale;
  labels: Labels;
}) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [invoice, setInvoice] = useState<AttachedDocument[]>([]);
  const form = useActionForm({
    schema: activateOptionSchema,
    action: activateOptionAction,
    onSuccess: () => {
      setDone(true);
      router.refresh();
    },
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-3" data-testid="activate-form">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
        <FormField form={form} name="amount" label={labels.amount} hint={labels.amountHint}>
          <Input {...form.controlProps("amount")} inputMode="decimal" dir="ltr" />
        </FormField>
        <FormField form={form} name="currency" label={labels.currency}>
          <FormSelect
            control={form.controlProps("currency")}
            options={OPTIONS.currencies.map((code) => ({ value: code, label: code }))}
            defaultValue={OPTIONS.currencies[0]}
          />
        </FormField>
      </div>
      <FormField form={form} name="paymentDate" label={labels.date}>
        <DateField
          id={form.controlProps("paymentDate").id}
          name="paymentDate"
          controlProps={form.controlProps("paymentDate")}
          locale={locale}
          placeholder={labels.chooseDate}
        />
      </FormField>
      <FormField form={form} name="method" label={labels.method} hint={labels.methodHint}>
        <Input {...form.controlProps("method")} maxLength={OPTIONS.paymentMethodMaxLength} />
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
