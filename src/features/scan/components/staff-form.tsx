"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useLocale } from "next-intl";
import { useState, useSyncExternalStore, useTransition } from "react";

import { useActionForm } from "@/components/forms/use-action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { notify } from "@/components/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { reportError } from "@/lib/errors/report";
import { useRouter } from "@/lib/i18n/navigation";

import { inviteScanAgentAction, revokeScanAgentAction } from "../staff-actions";
import { inviteScanAgentSchema } from "../schemas";

const subscribe = () => () => undefined;

function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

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
  const hydrated = useHydrated();
  const form = useActionForm({
    schema: inviteScanAgentSchema,
    action: inviteScanAgentAction,
    onSuccess: () => {
      form.formProps.ref.current?.reset();
      router.refresh();
    },
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-3">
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
      <Button
        {...form.submitProps}
        disabled={form.pending || !hydrated}
        className="lg:h-12 lg:font-sans lg:text-sm lg:font-bold"
      >
        {invite}
      </Button>
    </form>
  );
}

export type RevokeAgentLabels = {
  button: string;
  title: string;
  text: string;
  confirm: string;
  pending: string;
  keep: string;
  done: string;
  unreachable: string;
};

/** Ends an agent's access after a confirmation that names them and says what stops. */
export function RevokeAgentButton({
  eventId,
  staffId,
  labels,
}: {
  eventId: string;
  staffId: string;
  labels: RevokeAgentLabels;
}) {
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function revoke() {
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await revokeScanAgentAction({ eventId, staffId }, locale);
        if (!result.ok) {
          setError(result.error.message);
          return;
        }
        setOpen(false);
        notify.success(labels.done);
        router.refresh();
      } catch (failure) {
        if (navigator.onLine) reportError(failure);
        setError(labels.unreachable);
      }
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        disabled={!hydrated}
        className="self-start text-destructive lg:self-auto"
        onClick={() => {
          setError(undefined);
          setOpen(true);
        }}
      >
        {labels.button}
      </Button>
      <Dialog open={open} onOpenChange={(next) => (pending ? undefined : setOpen(next))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-all">{labels.title}</DialogTitle>
            <DialogDescription>{labels.text}</DialogDescription>
          </DialogHeader>
          <FormAlert message={error} />
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button type="button" variant="destructive" disabled={pending} onClick={revoke}>
              {pending ? (
                <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
              ) : null}
              {pending ? labels.pending : labels.confirm}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              {labels.keep}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
