"use client";

import { SendIcon } from "lucide-react";
import { useState } from "react";

import { DateField } from "@/components/date-field";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { OPTIONS, type Locale } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import { sendQuoteAction } from "../actions";
import { sendQuoteSchema } from "../schemas";

type Labels = {
  amount: string;
  amountHint: string;
  currency: string;
  validUntil: string;
  validUntilHint: string;
  chooseDate: string;
  note: string;
  submit: string;
  sending: string;
  done: string;
};

/** The administrator's quote: amount, currency (MRU by default), validity and a note. */
export function QuoteForm({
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
  const form = useActionForm({
    schema: sendQuoteSchema,
    action: sendQuoteAction,
    onSuccess: () => {
      setDone(true);
      router.refresh();
    },
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-3" data-testid="quote-form">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-2">
        <FormField form={form} name="amount" label={labels.amount} hint={labels.amountHint}>
          <Input {...form.controlProps("amount")} inputMode="decimal" dir="ltr" required />
        </FormField>
        <FormField form={form} name="currency" label={labels.currency}>
          <FormSelect
            control={form.controlProps("currency")}
            options={OPTIONS.currencies.map((code) => ({ value: code, label: code }))}
            defaultValue={OPTIONS.currencies[0]}
          />
        </FormField>
      </div>
      <FormField
        form={form}
        name="validUntil"
        label={labels.validUntil}
        hint={labels.validUntilHint}
      >
        <DateField
          id={form.controlProps("validUntil").id}
          name="validUntil"
          controlProps={form.controlProps("validUntil")}
          locale={locale}
          placeholder={labels.chooseDate}
        />
      </FormField>
      <FormField form={form} name="note" label={labels.note}>
        <Textarea {...form.controlProps("note")} maxLength={OPTIONS.quoteNoteMaxLength} rows={3} />
      </FormField>
      <FormAlert message={form.formError} />
      <p role="status" className="text-sm font-semibold text-success empty:hidden">
        {done && !form.pending ? labels.done : null}
      </p>
      <Button {...form.submitProps} size="md">
        <SendIcon aria-hidden className="rtl:-scale-x-100" />
        {form.pending ? labels.sending : labels.submit}
      </Button>
    </form>
  );
}
