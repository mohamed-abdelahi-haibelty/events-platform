"use client";

import { useState } from "react";

import { DateField } from "@/components/date-field";
import { ChoicePills } from "@/components/forms/choice-pills";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { useLeaveWarning } from "@/components/forms/use-leave-warning";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { OPTIONS, type Locale } from "@/lib/config";

import { logOptionCallAction } from "../actions";
import { logOptionCallSchema } from "../schemas";
import { useOptionOutcome } from "./use-option-outcome";

/** What came of a call, in one tap, with the day to call again and a private note. */
export function CallLogForm({
  requestId,
  locale,
  today,
  tomorrow,
  outcomes,
  listQuery,
  labels,
}: {
  requestId: string;
  locale: Locale;
  /** The agency's today and tomorrow (ISO). */
  today: string;
  tomorrow: string;
  outcomes: readonly { value: string; label: string }[];
  listQuery: Readonly<Record<string, string>>;
  labels: {
    outcome: string;
    note: string;
    noteHint: string;
    followUp: string;
    tomorrow: string;
    chooseDate: string;
    submit: string;
    sending: string;
    unsaved: string;
  };
}) {
  const showOutcome = useOptionOutcome(requestId, listQuery);
  const [outcome, setOutcome] = useState(outcomes[0]?.value ?? "");
  const [date, setDate] = useState({ value: "", version: 0 });
  const [dirty, setDirty] = useState(false);
  useLeaveWarning(dirty, labels.unsaved);
  const form = useActionForm({
    schema: logOptionCallSchema,
    action: logOptionCallAction,
    onSuccess: () => {
      setDirty(false);
      showOutcome("called");
    },
  });
  return (
    <form
      {...form.formProps}
      onInput={() => setDirty(true)}
      className="flex flex-col gap-3"
      data-testid="call-form"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <ChoicePills
        name="outcome"
        legend={labels.outcome}
        options={outcomes}
        value={outcome}
        onChange={setOutcome}
      />
      <div className="flex max-w-lg items-start gap-2">
        <FormField form={form} name="followUpOn" label={labels.followUp} className="min-w-0 flex-1">
          <DateField
            key={date.version}
            id={form.controlProps("followUpOn").id}
            name="followUpOn"
            controlProps={form.controlProps("followUpOn")}
            defaultValue={date.value}
            locale={locale}
            min={today}
            placeholder={labels.chooseDate}
          />
        </FormField>
        <Button
          type="button"
          variant="ghost"
          className="mt-6.5 bg-muted"
          onClick={() => {
            setDate(({ version }) => ({ value: tomorrow, version: version + 1 }));
            setDirty(true);
          }}
        >
          {labels.tomorrow}
        </Button>
      </div>
      <FormField form={form} name="note" label={labels.note} hint={labels.noteHint}>
        <Textarea
          {...form.controlProps("note")}
          dir="auto"
          rows={2}
          maxLength={OPTIONS.callNoteMaxLength}
        />
      </FormField>
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} variant="secondary" size="md" className="w-fit">
        {form.pending ? labels.sending : labels.submit}
      </Button>
    </form>
  );
}
