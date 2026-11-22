"use client";

import { useState } from "react";

import { DateField } from "@/components/date-field";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { FormSelect, type FormSelectOption } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SUPPORT, type Locale } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import {
  assignSupportRequestAction,
  changeSupportStatusAction,
  saveSupportNotesAction,
} from "../actions";
import {
  NO_OWNER,
  supportAssignSchema,
  supportNotesSchema,
  supportStatusChangeSchema,
} from "../schemas";

/** Moves the request to one of the statuses it can reach. */
export function SupportStatusForm({
  requestId,
  options,
  labels,
}: {
  requestId: string;
  options: readonly FormSelectOption[];
  labels: { moveTo: string; move: string };
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: supportStatusChangeSchema,
    action: changeSupportStatusAction,
    onSuccess: () => router.refresh(),
  });
  return (
    <form
      {...form.formProps}
      className="flex min-w-0 flex-col gap-2"
      data-testid="support-status-form"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <FormField form={form} name="status" label={labels.moveTo}>
        <FormSelect control={form.controlProps("status")} options={options} required />
      </FormField>
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} variant="secondary" size="md">
        {labels.move}
      </Button>
    </form>
  );
}

/** Gives the request an owner (an administrator), or none. */
export function SupportAssignForm({
  requestId,
  owners,
  current,
  labels,
}: {
  requestId: string;
  owners: readonly FormSelectOption[];
  current: string | null;
  labels: { owner: string; noOwner: string; assign: string };
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: supportAssignSchema,
    action: assignSupportRequestAction,
    onSuccess: () => router.refresh(),
  });
  return (
    <form
      {...form.formProps}
      className="flex min-w-0 flex-col gap-2"
      data-testid="support-assign-form"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <FormField form={form} name="assigneeId" label={labels.owner}>
        <FormSelect
          control={form.controlProps("assigneeId")}
          options={[{ value: NO_OWNER, label: labels.noOwner }, ...owners]}
          defaultValue={current ?? NO_OWNER}
        />
      </FormField>
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} variant="secondary" size="md">
        {labels.assign}
      </Button>
    </form>
  );
}

/** Internal notes (admins only), the note the organizer sees, and the next follow-up. */
export function SupportNotesForm({
  requestId,
  defaults,
  locale,
  labels,
}: {
  requestId: string;
  defaults: { internalNotes: string; publicNote: string; followUpOn: string };
  locale: Locale;
  labels: {
    internalNotes: string;
    internalNotesHint: string;
    publicNote: string;
    publicNoteHint: string;
    followUp: string;
    followUpHint: string;
    chooseDate: string;
    save: string;
    saved: string;
  };
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const form = useActionForm({
    schema: supportNotesSchema,
    action: saveSupportNotesAction,
    onSuccess: () => {
      setSaved(true);
      router.refresh();
    },
  });
  return (
    <form
      {...form.formProps}
      className="flex min-w-0 flex-col gap-3"
      data-testid="support-notes-form"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <FormField
        form={form}
        name="internalNotes"
        label={labels.internalNotes}
        hint={labels.internalNotesHint}
      >
        <Textarea
          {...form.controlProps("internalNotes")}
          defaultValue={defaults.internalNotes}
          maxLength={SUPPORT.internalNotesMaxLength}
          rows={4}
        />
      </FormField>
      <FormField
        form={form}
        name="publicNote"
        label={labels.publicNote}
        hint={labels.publicNoteHint}
      >
        <Textarea
          {...form.controlProps("publicNote")}
          defaultValue={defaults.publicNote}
          maxLength={SUPPORT.publicNoteMaxLength}
          rows={3}
        />
      </FormField>
      <FormField form={form} name="followUpOn" label={labels.followUp} hint={labels.followUpHint}>
        <DateField
          id={form.controlProps("followUpOn").id}
          name="followUpOn"
          defaultValue={defaults.followUpOn}
          controlProps={form.controlProps("followUpOn")}
          locale={locale}
          placeholder={labels.chooseDate}
        />
      </FormField>
      <FormAlert message={form.formError} />
      <p role="status" className="text-sm font-semibold text-success empty:hidden">
        {saved && !form.pending ? labels.saved : null}
      </p>
      <Button {...form.submitProps} size="md">
        {labels.save}
      </Button>
    </form>
  );
}
