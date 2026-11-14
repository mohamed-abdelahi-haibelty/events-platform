"use client";

import { CheckIcon, MailIcon } from "lucide-react";
import { useFormatter, useLocale } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { track } from "@/lib/analytics/track";
import { AUTH, type Locale } from "@/lib/config";
import { Turnstile } from "./turnstile";

import { requestCodeAction, verifyCodeAction } from "../actions";
import { requestCodeSchema, verifyCodeSchema } from "../schemas";

export type SignInLabels = {
  email: string;
  send: string;
  sending: string;
  codeTitle: string;
  code: string;
  sent: string;
  verify: string;
  verifying: string;
  resend: string;
  cooldown: string;
  changeEmail: string;
};

export function SignInForm({
  labels,
  siteKey,
  next,
}: {
  labels: SignInLabels;
  siteKey: string;
  next: string;
}) {
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const [email, setEmail] = useState<string>();
  const [token, setToken] = useState("");
  const [challenge, setChallenge] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [digits, setDigits] = useState("");
  const started = useRef(false);
  useEffect(() => {
    if (!remaining) return;
    const timer = setTimeout(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);
  const request = useActionForm({
    schema: requestCodeSchema,
    action: async (input, locale) => {
      const result = await requestCodeAction(input, locale);
      setToken("");
      setChallenge((value) => value + 1);
      return result;
    },
    onSuccess(data) {
      setEmail(data.email);
      setRemaining(AUTH.resendSeconds);
    },
  });
  const verify = useActionForm({
    schema: verifyCodeSchema,
    action: verifyCodeAction,
    onSuccess(data) {
      window.location.replace(data.destination);
    },
  });
  return (
    <div className="flex flex-col gap-3">
      <form
        {...request.formProps}
        className="flex flex-col gap-3 rounded-lg bg-card p-5"
        onFocus={() => {
          if (!started.current) {
            track("sign_in_started", { locale });
            started.current = true;
          }
        }}
      >
        <label {...request.labelProps("email")} className="text-small font-semibold">
          {labels.email}
        </label>
        <Input
          {...request.controlProps("email")}
          type="email"
          autoComplete="email"
          maxLength={254}
          readOnly={!!email}
          dir="ltr"
        />
        <p {...request.errorProps("email")} className="text-small text-destructive">
          {request.fieldError("email")}
        </p>
        <input type="hidden" name="turnstileToken" value={token} />
        <Turnstile key={challenge} siteKey={siteKey} locale={locale} onToken={setToken} />
        <FormAlert message={request.formError} />
        <Button
          {...request.submitProps}
          disabled={request.pending || remaining > 0 || !token}
          size="md"
        >
          <MailIcon aria-hidden />
          {request.pending
            ? labels.sending
            : email
              ? remaining > 0
                ? labels.cooldown.replace("{seconds}", format.number(remaining))
                : labels.resend
              : labels.send}
        </Button>
      </form>
      {email ? (
        <form {...verify.formProps} className="flex flex-col gap-3 rounded-lg bg-card p-5">
          <h2 className="font-display text-h3 font-extrabold">{labels.codeTitle}</h2>
          <p className="text-small text-muted-foreground">{labels.sent}</p>
          <input type="hidden" name="email" value={email} />
          <input type="hidden" name="next" value={next} />
          <label {...verify.labelProps("code")} className="sr-only">
            {labels.code}
          </label>
          <div
            className="relative rounded-sm focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
            dir="ltr"
          >
            <div aria-hidden="true" className="grid grid-cols-6 gap-2">
              {Array.from({ length: 6 }, (_, index) => (
                <span
                  key={index}
                  className={`flex h-16 items-center justify-center rounded-sm bg-input font-display text-h1 ${digits[index] ? "ring-2 ring-primary ring-inset" : ""}`}
                >
                  {digits[index]}
                </span>
              ))}
            </div>
            <Input
              {...verify.controlProps("code")}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              dir="ltr"
              onChange={(event) => setDigits(event.target.value)}
              className="absolute inset-0 h-full opacity-0"
            />
          </div>
          <p {...verify.errorProps("code")} className="text-small text-destructive">
            {verify.fieldError("code")}
          </p>
          <FormAlert message={verify.formError} />
          <Button {...verify.submitProps}>
            <CheckIcon aria-hidden />
            {verify.pending ? labels.verifying : labels.verify}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setEmail(undefined);
              setRemaining(0);
              setDigits("");
            }}
          >
            {labels.changeEmail}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
