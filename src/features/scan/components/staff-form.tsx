"use client";

import { useRef } from "react";

import { useActionForm } from "@/components/forms/use-action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRouter } from "@/lib/i18n/navigation";

import { inviteScanAgentAction, revokeScanAgentAction } from "../staff-actions";
import { inviteScanAgentSchema, revokeScanAgentSchema } from "../schemas";

export function InviteAgentForm({
  eventId,
  email,
  invite,
}: {
  eventId: string;
  email: string;
  invite: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const form = useActionForm({
    schema: inviteScanAgentSchema,
    action: inviteScanAgentAction,
    onSuccess: () => {
      formRef.current?.reset();
      router.refresh();
    },
  });
  return (
    <form {...form.formProps} ref={formRef} className="flex flex-col gap-3">
      <input type="hidden" name="eventId" value={eventId} />
      <FormField form={form} name="email" label={email}>
        <Input
          {...form.controlProps("email")}
          type="email"
          autoComplete="off"
          maxLength={254}
          dir="ltr"
          required
        />
      </FormField>
      <FormAlert message={form.formError} />
      <Button {...form.submitProps}>{invite}</Button>
    </form>
  );
}

export function RevokeAgentForm({
  eventId,
  staffId,
  label,
}: {
  eventId: string;
  staffId: string;
  label: string;
}) {
  const router = useRouter();
  const form = useActionForm({
    schema: revokeScanAgentSchema,
    action: revokeScanAgentAction,
    onSuccess: () => router.refresh(),
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-2">
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="staffId" value={staffId} />
      <FormAlert message={form.formError} />
      <Button {...form.submitProps} variant="ghost">
        {label}
      </Button>
    </form>
  );
}
