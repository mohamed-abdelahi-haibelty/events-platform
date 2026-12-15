"use client";

import { CheckIcon, LoaderCircleIcon, PhoneIcon } from "lucide-react";
import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { readForm, useActionForm } from "@/components/forms/use-action-form";
import { notify } from "@/components/notify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useRouter } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { requestOptionsAction } from "../actions";
import type { PaidOption } from "../lib/status";
import { requestOptionsSchema } from "../schemas";

export type OptionRequestLabels = {
  cta: string;
  sending: string;
  phone: string;
  phoneHint: string;
  send: string;
  done: string;
};

/**
 * The one-tap request: "I'm interested", and the agency calls back. When a number is
 * already known (the organization's or the account's) the tap sends at once; otherwise
 * it opens a single phone field first. After sending, the page refreshes to show the
 * request in progress, and a status line confirms it.
 */
export function OptionRequestButton({
  eventId,
  options,
  phoneKnown,
  labels,
  tone = "primary",
  look = "solid",
  name,
  status,
  className,
  testId,
}: {
  eventId: string;
  options: readonly PaidOption[];
  phoneKnown: boolean;
  labels: OptionRequestLabels;
  /** `primary`: ink on light surfaces; `lime`: on the dark green surfaces. */
  tone?: "primary" | "lime";
  /** `quiet` and `link`: one of many in a list, lighter than the rows' names. */
  look?: "solid" | "quiet" | "link";
  /** A fuller accessible name (starting with the visible words), where several are listed. */
  name?: string;
  /** Where the option stands now, beside a `quiet` button. */
  status?: string;
  className?: string;
  testId?: string;
}) {
  const router = useRouter();
  const [askPhone, setAskPhone] = useState(false);
  const [done, setDone] = useState(false);
  const form = useActionForm({
    schema: requestOptionsSchema,
    action: requestOptionsAction,
    readValues: (element) => ({ ...readForm(element), eventId, options: [...options] }),
    onSuccess: () => {
      setDone(true);
      // The refresh may replace this button (another offer, or none): the toast stays.
      notify.success(labels.done);
      router.refresh();
    },
  });
  const buttonClass = {
    solid: cn(
      "w-full sm:w-auto sm:self-start",
      tone === "lime" && "bg-brand-lime text-foreground hover:bg-brand-lime/90",
    ),
    quiet: "border-[1.5px] border-foreground bg-card font-bold",
    link: "rounded-sm px-0 underline underline-offset-4 hover:translate-y-0",
  }[look];

  if (done)
    return (
      <p
        role="status"
        className={cn("flex items-center gap-2 text-small font-bold", className)}
        data-testid={testId ? `${testId}-done` : undefined}
      >
        <CheckIcon aria-hidden className="size-5 shrink-0" strokeWidth={2.6} />
        {labels.done}
      </p>
    );

  return (
    <form
      {...form.formProps}
      className={cn("flex flex-col gap-2.5", className)}
      data-testid={testId}
    >
      {askPhone ? (
        <FormField form={form} name="phone" label={labels.phone} hint={labels.phoneHint}>
          <Input
            {...form.controlProps("phone")}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            maxLength={40}
            className="bg-card"
            // Opened by the tap that asked for it: typing can start at once.
            autoFocus
          />
        </FormField>
      ) : null}
      <FormAlert message={form.formError} />
      <div className={look === "solid" ? "contents" : "flex flex-wrap items-center gap-x-3"}>
        {status && !askPhone ? (
          <span data-stage="available" className="text-small text-muted-foreground">
            {status}
          </span>
        ) : null}
        <Button
          {...form.submitProps}
          {...(look === "solid" ? { size: "md" as const } : { variant: "ghost" as const })}
          aria-label={form.pending || askPhone ? undefined : name}
          className={buttonClass}
          onClick={(event) => {
            if (phoneKnown || askPhone) return;
            event.preventDefault();
            setAskPhone(true);
          }}
        >
          {form.pending ? (
            <LoaderCircleIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
          ) : askPhone ? (
            <PhoneIcon aria-hidden />
          ) : null}
          {form.pending ? labels.sending : askPhone ? labels.send : labels.cta}
        </Button>
      </div>
    </form>
  );
}
