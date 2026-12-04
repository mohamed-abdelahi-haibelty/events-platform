"use client";

import { CheckCircle2Icon, SendIcon } from "lucide-react";
import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SUPPORT } from "@/lib/config";
import { Link } from "@/lib/i18n/navigation";

import { createSupportRequestAction } from "../actions";
import type { SupportKind } from "../lib/status";
import { NO_EVENT, supportRequestFormSchema } from "../schemas";

export type SupportRequestFormLabels = {
  kind: string;
  kinds: Record<SupportKind, string>;
  event: string;
  noEvent: string;
  message: string;
  messageHint: string;
  contactMethod: string;
  byEmail: string;
  byPhone: string;
  contactEmail: string;
  contactPhone: string;
  preferredTime: string;
  preferredTimeHint: string;
  submit: string;
  sending: string;
  successTitle: string;
  successBody: string;
  toList: string;
};

type Method = "email" | "phone";

/**
 * The organizer's request to the agency: the kind of help, an optional event of theirs,
 * the message and how to reach them (prefilled from the organizer profile).
 */
export function SupportRequestForm({
  organizerId,
  contacts,
  events,
  defaults,
  labels,
}: {
  organizerId: string;
  contacts: Record<Method, string>;
  events: readonly { id: string; title: string }[];
  defaults: { kind: SupportKind | null; eventId: string | null };
  labels: SupportRequestFormLabels;
}) {
  const [sent, setSent] = useState(false);
  const [method, setMethod] = useState<Method>("email");
  const [contact, setContact] = useState(contacts.email);
  const form = useActionForm({
    schema: supportRequestFormSchema,
    action: createSupportRequestAction,
    onSuccess: () => setSent(true),
  });

  const changeMethod = (next: string | null) => {
    if (next !== "email" && next !== "phone") return;
    // Swap the prefilled contact, but keep what the organizer typed.
    if (contact === contacts[method]) setContact(contacts[next]);
    setMethod(next);
  };

  if (sent)
    return (
      <div role="status" className="flex flex-col items-start gap-3">
        <CheckCircle2Icon aria-hidden className="size-8 text-success" />
        <h2 className="font-display text-h2">{labels.successTitle}</h2>
        <p className="text-body">{labels.successBody}</p>
        <Link href="/organizer/support" className={buttonVariants({ variant: "secondary" })}>
          {labels.toList}
        </Link>
      </div>
    );

  return (
    <form {...form.formProps} className="flex flex-col gap-4" data-testid="support-request-form">
      <input type="hidden" name="organizerId" value={organizerId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField form={form} name="kind" label={labels.kind}>
          <FormSelect
            control={form.controlProps("kind")}
            options={(Object.keys(labels.kinds) as SupportKind[]).map((kind) => ({
              value: kind,
              label: labels.kinds[kind],
            }))}
            defaultValue={defaults.kind}
            required
          />
        </FormField>
        <FormField form={form} name="eventId" label={labels.event}>
          <FormSelect
            control={form.controlProps("eventId")}
            options={[
              { value: NO_EVENT, label: labels.noEvent },
              ...events.map((event) => ({ value: event.id, label: event.title })),
            ]}
            defaultValue={defaults.eventId ?? NO_EVENT}
          />
        </FormField>
      </div>
      <FormField form={form} name="message" label={labels.message} hint={labels.messageHint}>
        <Textarea
          {...form.controlProps("message")}
          rows={6}
          maxLength={SUPPORT.messageMaxLength}
          required
        />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField form={form} name="contactMethod" label={labels.contactMethod}>
          <FormSelect
            control={form.controlProps("contactMethod")}
            options={[
              { value: "email", label: labels.byEmail },
              { value: "phone", label: labels.byPhone },
            ]}
            defaultValue="email"
            onValueChange={changeMethod}
            required
          />
        </FormField>
        <FormField
          form={form}
          name="contactValue"
          label={method === "email" ? labels.contactEmail : labels.contactPhone}
        >
          <Input
            {...form.controlProps("contactValue")}
            value={contact}
            onChange={(event) => setContact(event.target.value)}
            type={method === "email" ? "email" : "tel"}
            autoComplete={method === "email" ? "email" : "tel"}
            dir="ltr"
            maxLength={SUPPORT.contactMaxLength}
            required
          />
        </FormField>
      </div>
      <FormField
        form={form}
        name="preferredTime"
        label={labels.preferredTime}
        hint={labels.preferredTimeHint}
      >
        <Input {...form.controlProps("preferredTime")} maxLength={SUPPORT.preferredTimeMaxLength} />
      </FormField>
      <FormAlert message={form.formError} />
      <Button
        {...form.submitProps}
        width="full"
        className="sm:w-auto sm:self-end lg:h-11 lg:px-4 lg:font-sans lg:text-sm lg:font-bold"
      >
        <SendIcon aria-hidden className="rtl:-scale-x-100" />
        {form.pending ? labels.sending : labels.submit}
      </Button>
    </form>
  );
}
