"use client";

import { CheckCircle2Icon, SendIcon } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useActionForm } from "@/components/forms/use-action-form";
import { Turnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SPONSOR_INQUIRIES, type Locale } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { sponsorInquiryFormSchema } from "../schemas";

export type InquiryFormLabels = {
  name: string;
  company: string;
  email: string;
  phone: string;
  message: string;
  messageHint: string;
  honeypot: string;
  consent: string;
  submit: string;
  successTitle: string;
  successBody: string;
};

/**
 * The sponsor's message to an event's organizer. No account; Turnstile, a hidden
 * honeypot and server limits keep robots out. Success is confirmed in place.
 */
export function InquiryForm({
  eventId,
  siteKey,
  labels,
  action,
  children,
}: {
  eventId: string;
  siteKey: string;
  labels: InquiryFormLabels;
  action: SafeAction<{ sent: boolean }>;
  /** Shown under the confirmation (the way back to the event). */
  children?: React.ReactNode;
}) {
  const locale = useLocale() as Locale;
  const [token, setToken] = useState("");
  const [challenge, setChallenge] = useState(0);
  const [sent, setSent] = useState(false);
  const form = useActionForm({
    schema: sponsorInquiryFormSchema,
    action: async (input, requestLocale) => {
      const result = await action(input, requestLocale);
      // Turnstile tokens are single-use: a refused submission needs a new one.
      if (!result.ok) {
        setToken("");
        setChallenge((value) => value + 1);
      }
      return result;
    },
    onSuccess: () => setSent(true),
  });

  useEffect(() => {
    void import("@/lib/analytics/track").then(({ track }) => track("sponsor_inquiry_opened", {}));
  }, []);

  if (sent)
    return (
      <div role="status" className="flex flex-col items-start gap-3">
        <CheckCircle2Icon aria-hidden className="size-8 text-success" />
        <h2 className="font-display text-h2">{labels.successTitle}</h2>
        <p className="text-body">{labels.successBody}</p>
        {children}
      </div>
    );

  return (
    <form {...form.formProps} className="flex flex-col gap-4">
      <input type="hidden" name="eventId" value={eventId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField form={form} name="name" label={labels.name}>
          <Input
            {...form.controlProps("name")}
            autoComplete="name"
            maxLength={SPONSOR_INQUIRIES.nameMaxLength}
            required
          />
        </FormField>
        <FormField form={form} name="company" label={labels.company}>
          <Input
            {...form.controlProps("company")}
            autoComplete="organization"
            maxLength={SPONSOR_INQUIRIES.companyMaxLength}
            required
          />
        </FormField>
        <FormField form={form} name="email" label={labels.email}>
          <Input
            {...form.controlProps("email")}
            type="email"
            dir="ltr"
            autoComplete="email"
            maxLength={SPONSOR_INQUIRIES.emailMaxLength}
            required
          />
        </FormField>
        <FormField form={form} name="phone" label={labels.phone}>
          <Input {...form.controlProps("phone")} type="tel" dir="ltr" autoComplete="tel" />
        </FormField>
      </div>
      <FormField form={form} name="message" label={labels.message} hint={labels.messageHint}>
        <Textarea
          {...form.controlProps("message")}
          rows={6}
          maxLength={SPONSOR_INQUIRIES.messageMaxLength}
          required
        />
      </FormField>
      {/* Honeypot: hidden from people and assistive technology; robots fill it in. */}
      <div aria-hidden className="sr-only">
        <label>
          {labels.honeypot}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <p className="text-small text-muted-foreground">{labels.consent}</p>
      <input type="hidden" name="turnstileToken" value={token} />
      <Turnstile
        key={challenge}
        siteKey={siteKey}
        locale={locale}
        action="sponsor-inquiry"
        onToken={setToken}
      />
      <FormAlert message={form.formError} />
      <Button
        {...form.submitProps}
        disabled={form.pending || !token}
        width="full"
        className="sm:w-auto sm:self-end"
      >
        <SendIcon aria-hidden className="rtl:-scale-x-100" />
        {labels.submit}
      </Button>
    </form>
  );
}
