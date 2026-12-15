"use client";

import {
  ClipboardListIcon,
  HandshakeIcon,
  LoaderCircleIcon,
  MegaphoneIcon,
  MessageCircleQuestionIcon,
  PhoneIcon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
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
import { Textarea } from "@/components/ui/textarea";
import { SUPPORT } from "@/lib/config";
import { useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { createSupportRequestAction } from "../actions";
import { SUPPORT_KINDS, type SupportKind } from "../lib/status";
import { supportRequestFormSchema } from "../schemas";

const LOOK: Record<SupportKind, { icon: LucideIcon; tone: string }> = {
  communication: { icon: MegaphoneIcon, tone: "bg-brand-sky" },
  organization: { icon: ClipboardListIcon, tone: "bg-brand-peach" },
  sponsorship: { icon: HandshakeIcon, tone: "bg-brand-lime" },
  other: { icon: MessageCircleQuestionIcon, tone: "bg-card" },
};

export type SupportCallLabels = {
  needs: Record<SupportKind, { name: string; example: string }>;
  dialogText: string;
  phone: string;
  detail: string;
  detailHint: string;
  submit: string;
  sending: string;
  done: string;
  close: string;
};

/**
 * "What do you need help with?": each need is a button; the next tap confirms the number
 * and the agency calls. Nothing has to be written, the need is talked through on the phone.
 */
export function SupportCallForm({
  organizerId,
  eventId,
  phone,
  labels,
}: {
  organizerId: string;
  /** The event the organizer came from, attached to the request. */
  eventId: string | null;
  phone: string;
  labels: SupportCallLabels;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<SupportKind>("communication");
  const [open, setOpen] = useState(false);
  const form = useActionForm({
    schema: supportRequestFormSchema,
    action: createSupportRequestAction,
    readValues: (element) => ({
      ...readForm(element),
      organizerId,
      kind,
      eventId: eventId ?? "",
      contactMethod: "phone",
    }),
    onSuccess: () => {
      setOpen(false);
      notify.success(labels.done);
      router.refresh();
    },
  });

  return (
    <>
      <ul className="grid gap-2.5 sm:grid-cols-2 lg:gap-3">
        {SUPPORT_KINDS.map((need) => {
          const { icon: Icon, tone } = LOOK[need];
          return (
            <li key={need}>
              <button
                type="button"
                aria-haspopup="dialog"
                data-testid={`need-${need}`}
                onClick={() => {
                  setKind(need);
                  setOpen(true);
                }}
                className={cn(
                  "flex size-full min-h-20 cursor-pointer items-center gap-4 rounded-lg p-4 text-start transition-transform duration-180 ease-out-soft hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-98 motion-reduce:transition-none lg:p-5",
                  tone,
                )}
              >
                <Icon aria-hidden className="size-7 shrink-0" />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-display text-h3 font-extrabold">
                    {labels.needs[need].name}
                  </span>
                  <span className="text-small text-pretty">{labels.needs[need].example}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Dialog open={open} onOpenChange={(next) => (form.pending ? undefined : setOpen(next))}>
        <DialogContent closeLabel={labels.close}>
          <DialogHeader>
            <DialogTitle className="pe-12">{labels.needs[kind].name}</DialogTitle>
            <DialogDescription>{labels.dialogText}</DialogDescription>
          </DialogHeader>
          <form
            {...form.formProps}
            className="flex flex-col gap-4"
            data-testid="support-request-form"
          >
            <FormField form={form} name="contactValue" label={labels.phone}>
              <Input
                {...form.controlProps("contactValue")}
                defaultValue={phone}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                maxLength={SUPPORT.contactMaxLength}
                required
              />
            </FormField>
            <FormField form={form} name="message" label={labels.detail} hint={labels.detailHint}>
              <Textarea
                {...form.controlProps("message")}
                rows={2}
                maxLength={SUPPORT.messageMaxLength}
              />
            </FormField>
            <FormAlert message={form.formError} />
            <Button {...form.submitProps} width="full">
              {form.pending ? (
                <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
              ) : (
                <PhoneIcon aria-hidden />
              )}
              {form.pending ? labels.sending : labels.submit}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
