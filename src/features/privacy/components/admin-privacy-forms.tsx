"use client";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { FormSelect, type FormSelectOption } from "@/components/form-select";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PRIVACY } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";

import {
  closeDataRequestAction,
  correctSnapshotAction,
  createDataRequestForUserAction,
  startDataRequestAction,
} from "../admin-actions";
import {
  adminDataRequestSchema,
  dataRequestCloseSchema,
  dataRequestStartSchema,
  snapshotCorrectionSchema,
} from "../schemas";

/** Records a request received by email or phone, for the account with that address. */
export function NewDataRequestForm({
  kinds,
  channels,
  labels,
}: {
  kinds: readonly FormSelectOption[];
  channels: readonly FormSelectOption[];
  labels: {
    email: string;
    kind: string;
    channel: string;
    kindPlaceholder: string;
    channelPlaceholder: string;
    /** When the legal clock starts, and that the person is told. */
    clock: string;
    /** Confirms a second open request of the same kind. */
    another: string;
    details: string;
    detailsHint: string;
    submit: string;
  };
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: adminDataRequestSchema,
    action: createDataRequestForUserAction,
    onSuccess: ({ id }) => router.push({ pathname: "/admin/data-requests/[id]", params: { id } }),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-3" data-testid="new-data-request-form">
      <FormField form={form} name="email" label={labels.email}>
        <Input
          {...form.controlProps("email")}
          type="email"
          dir="ltr"
          autoComplete="off"
          maxLength={254}
          required
        />
      </FormField>
      <FormField form={form} name="kind" label={labels.kind}>
        <FormSelect
          control={form.controlProps("kind")}
          options={kinds}
          placeholder={labels.kindPlaceholder}
          required
        />
      </FormField>
      <FormField form={form} name="channel" label={labels.channel}>
        <FormSelect
          control={form.controlProps("channel")}
          options={channels}
          placeholder={labels.channelPlaceholder}
          required
        />
      </FormField>
      <div>
        <FormField form={form} name="details" label={labels.details} hint={labels.detailsHint}>
          <Textarea
            {...form.controlProps("details")}
            rows={3}
            maxLength={PRIVACY.detailsMaxLength}
            dir="auto"
          />
        </FormField>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">{labels.clock}</p>
        <FormAlert message={form.formError} />
        {form.errorCode === "DATA_REQUEST_EXISTS" ? (
          <label className="flex min-h-11 items-center gap-3 text-sm font-semibold">
            <input
              {...form.controlProps("another")}
              type="checkbox"
              className="size-6 shrink-0 accent-success"
            />
            {labels.another}
          </label>
        ) : null}
        <Button {...form.submitProps} size="md">
          {labels.submit}
        </Button>
      </div>
    </form>
  );
}

/**
 * The queue comes first: a request received by e-mail or phone is recorded from a side
 * sheet opened by the header button, then opens on its own page.
 */
export function NewDataRequestSheet({
  sheet,
  ...form
}: Parameters<typeof NewDataRequestForm>[0] & {
  sheet: { open: string; title: string; description: string; close: string };
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button size="md" />}>
        <PlusIcon aria-hidden />
        {sheet.open}
      </SheetTrigger>
      <SheetContent side="end" closeLabel={sheet.close} className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{sheet.title}</SheetTitle>
          <SheetDescription>{sheet.description}</SheetDescription>
        </SheetHeader>
        <NewDataRequestForm {...form} />
      </SheetContent>
    </Sheet>
  );
}

/** Open → in progress. */
export function StartDataRequestForm({ requestId, label }: { requestId: string; label: string }) {
  const router = useRouter();
  const form = useActionForm({
    schema: dataRequestStartSchema,
    action: startDataRequestAction,
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} variant="secondary" size="md">
        {label}
      </Button>
    </form>
  );
}

/** Closes with the resolution note the person receives; a deletion erases the account. */
export function CloseDataRequestForm({
  requestId,
  destructive,
  labels,
}: {
  requestId: string;
  destructive: boolean;
  labels: { note: string; noteHint: string; submit: string };
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: dataRequestCloseSchema,
    action: closeDataRequestAction,
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-3" data-testid="close-data-request">
      <input type="hidden" name="requestId" value={requestId} />
      <FormField form={form} name="note" label={labels.note} hint={labels.noteHint}>
        <Textarea
          {...form.controlProps("note")}
          rows={3}
          maxLength={PRIVACY.noteMaxLength}
          required
          dir="auto"
        />
      </FormField>
      <FormAlert message={form.formError} />
      <Button
        {...form.submitProps}
        variant={destructive ? "destructive" : "secondary"}
        size="md"
        className="self-start"
      >
        {labels.submit}
      </Button>
    </form>
  );
}

/** Corrects one shared field of one of the person's registrations. */
export function SnapshotCorrectionForm({
  requestId,
  registrationId,
  fields,
  labels,
}: {
  requestId: string;
  registrationId: string;
  fields: readonly FormSelectOption[];
  labels: { field: string; value: string; submit: string };
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: snapshotCorrectionSchema,
    action: correctSnapshotAction,
    onSuccess: () => router.refresh(),
  });
  return (
    <form
      {...form.formProps}
      className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] sm:items-end"
      data-testid="snapshot-correction"
    >
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="registrationId" value={registrationId} />
      <FormField form={form} name="field" label={labels.field}>
        <FormSelect control={form.controlProps("field")} options={fields} required />
      </FormField>
      <FormField form={form} name="value" label={labels.value}>
        <Input {...form.controlProps("value")} maxLength={254} required dir="auto" />
      </FormField>
      <Button {...form.submitProps} variant="secondary" size="md">
        {labels.submit}
      </Button>
      <div className="sm:col-span-3">
        <FormAlert message={form.formError} />
      </div>
    </form>
  );
}
