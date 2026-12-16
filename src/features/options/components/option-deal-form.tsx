"use client";

import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useRef, useState } from "react";

import { DateField } from "@/components/date-field";
import { FormSelect } from "@/components/form-select";
import { ChoicePills } from "@/components/forms/choice-pills";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { useLeaveWarning } from "@/components/forms/use-leave-warning";
import { type AttachedDocument, DocumentUploader } from "@/components/media/document-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OPTIONS, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

import { activateOptionAction, updateOptionDealAction } from "../actions";
import { parseAmount, toMajorUnits, typedCurrency } from "../lib/quote";
import { activateOptionSchema, updateOptionDealSchema } from "../schemas";
import { useOptionOutcome } from "./use-option-outcome";

export type DealFormLabels = {
  amount: string;
  amountHint: string;
  /** "Sera noté : {amount}", with the amount left to fill in. */
  amountRead: string;
  currency: string;
  more: string;
  date: string;
  today: string;
  chooseDate: string;
  method: string;
  methods: readonly { value: string; label: string }[];
  methodOther: string;
  methodHint: string;
  invoiceNumber: string;
  invoiceNumberHint: string;
  invoiceFile: string;
  invoiceFileHint: string;
  invoiceKept: string;
  submit: string;
  sending: string;
  notice?: string;
  unsaved: string;
};

export type DealDefaults = {
  amount: number | null;
  currency: string | null;
  paymentDate: string | null;
  method: string | null;
  invoiceNumber: string | null;
  hasInvoiceFile: boolean;
};

const OTHER = "other";

/**
 * The deal agreed on the phone. While the request waits it activates the option, amount
 * first and the payment folded away; on an active option it completes or corrects what
 * was noted. Nothing in it is required.
 */
export function OptionDealForm({
  mode,
  requestId,
  locale,
  today,
  defaults,
  listQuery,
  labels,
}: {
  mode: "activate" | "update";
  requestId: string;
  locale: Locale;
  /** The agency's day: a payment already received is never later. */
  today: string;
  defaults: DealDefaults;
  listQuery: Readonly<Record<string, string>>;
  labels: DealFormLabels;
}) {
  const showOutcome = useOptionOutcome(requestId, listQuery);
  const [dirty, setDirty] = useState(false);
  const [invoice, setInvoice] = useState<AttachedDocument[]>([]);
  const [typed, setTyped] = useState(
    defaults.amount === null ? "" : String(toMajorUnits(defaults.amount)),
  );
  const [currency, setCurrency] = useState(defaults.currency ?? OPTIONS.currencies[0]);
  const known = labels.methods.some(({ value }) => value === defaults.method);
  const [method, setMethod] = useState(
    defaults.method === null ? "" : known ? defaults.method : OTHER,
  );
  const [date, setDate] = useState({ value: defaults.paymentDate ?? "", version: 0 });
  const more = useRef<HTMLDetailsElement>(null);
  useLeaveWarning(dirty, labels.unsaved);
  const activating = mode === "activate";
  const form = useActionForm<unknown>({
    schema: activating ? activateOptionSchema : updateOptionDealSchema,
    action: activating ? activateOptionAction : updateOptionDealAction,
    onInvalid: (fields) => {
      // A folded field cannot take the focus.
      if (more.current && fields.some((field) => field !== "amount")) more.current.open = true;
    },
    onSuccess: () => {
      setDirty(false);
      showOutcome(activating ? "activated" : "deal");
    },
  });
  const minor = typed ? parseAmount(typed) : null;
  const read =
    minor === null
      ? null
      : getAppFormatter({ locale }).number(minor / 100, {
          style: "currency",
          currency: typedCurrency(typed) ?? currency,
          numberingSystem: "latn",
          minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
        });
  const filled =
    defaults.paymentDate !== null || defaults.method !== null || defaults.invoiceNumber !== null;

  return (
    <form
      {...form.formProps}
      onInput={() => setDirty(true)}
      className="flex flex-col gap-3"
      data-testid={activating ? "activate-form" : "deal-form"}
    >
      <input type="hidden" name="requestId" value={requestId} />
      <div className="grid max-w-lg grid-cols-[minmax(0,1fr)_7rem] gap-2">
        <FormField form={form} name="amount" label={labels.amount} hint={labels.amountHint}>
          <Input
            {...form.controlProps("amount")}
            inputMode="decimal"
            dir="ltr"
            defaultValue={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </FormField>
        <FormField form={form} name="currency" label={labels.currency}>
          <FormSelect
            control={form.controlProps("currency")}
            options={OPTIONS.currencies.map((code) => ({ value: code, label: code }))}
            defaultValue={currency}
            onValueChange={(value) => {
              setCurrency(value ?? OPTIONS.currencies[0]);
              setDirty(true);
            }}
          />
        </FormField>
      </div>
      <p aria-live="polite" className="text-small font-semibold empty:hidden">
        {read ? (
          <>
            {labels.amountRead} <bdi>{read}</bdi>
          </>
        ) : null}
      </p>
      <details ref={more} open={filled} className="group/more rounded-md bg-muted/60">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md px-3 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
          <ChevronDownIcon
            aria-hidden
            className="size-4.5 transition-transform group-open/more:rotate-180"
          />
          {labels.more}
        </summary>
        <div className="flex flex-col gap-3 rounded-b-md bg-card p-3">
          <div className="flex max-w-lg items-start gap-2">
            <FormField
              form={form}
              name="paymentDate"
              label={labels.date}
              className="min-w-0 flex-1"
            >
              <DateField
                key={date.version}
                id={form.controlProps("paymentDate").id}
                name="paymentDate"
                controlProps={form.controlProps("paymentDate")}
                defaultValue={date.value}
                locale={locale}
                max={today}
                placeholder={labels.chooseDate}
              />
            </FormField>
            <Button
              type="button"
              variant="ghost"
              className="mt-6.5 bg-muted"
              onClick={() => {
                setDate(({ version }) => ({ value: today, version: version + 1 }));
                setDirty(true);
              }}
            >
              {labels.today}
            </Button>
          </div>
          <ChoicePills
            name="methodChoice"
            legend={labels.method}
            options={[...labels.methods, { value: OTHER, label: labels.methodOther }]}
            value={method}
            onChange={setMethod}
          />
          {method === OTHER ? (
            <FormField
              form={form}
              name="method"
              label={labels.methodOther}
              hint={labels.methodHint}
              className="max-w-lg min-w-0"
            >
              <Input
                {...form.controlProps("method")}
                dir="auto"
                defaultValue={known ? "" : (defaults.method ?? "")}
                maxLength={OPTIONS.paymentMethodMaxLength}
              />
            </FormField>
          ) : (
            <input type="hidden" name="method" value={method} />
          )}
          <FormField
            form={form}
            name="invoiceNumber"
            label={labels.invoiceNumber}
            hint={labels.invoiceNumberHint}
            className="max-w-lg min-w-0"
          >
            <Input
              {...form.controlProps("invoiceNumber")}
              defaultValue={defaults.invoiceNumber ?? ""}
              maxLength={OPTIONS.invoiceNumberMaxLength}
              dir="ltr"
            />
          </FormField>
          <DocumentUploader
            label={labels.invoiceFile}
            hint={
              defaults.hasInvoiceFile
                ? `${labels.invoiceKept} ${labels.invoiceFileHint}`
                : labels.invoiceFileHint
            }
            value={invoice}
            onChange={(documents) => {
              setInvoice(documents);
              setDirty(true);
            }}
            max={1}
            name="invoicePublicId"
          />
        </div>
      </details>
      <FormAlert message={form.formError} />
      <div className="flex flex-col gap-2">
        <Button {...form.submitProps} size="md" className="w-fit">
          <CheckIcon aria-hidden />
          {form.pending ? labels.sending : labels.submit}
        </Button>
        {labels.notice ? <p className="text-small text-muted-foreground">{labels.notice}</p> : null}
      </div>
    </form>
  );
}
