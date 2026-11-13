"use client";

import { useFormatter, useLocale } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { track } from "@/lib/analytics/track";
import { AUTH, type Locale } from "@/lib/config";
import { getPathname } from "@/lib/i18n/navigation";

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

export function SignInForm({ labels }: { labels: SignInLabels }) {
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const [email, setEmail] = useState<string>();
  const [remaining, setRemaining] = useState(0);
  const started = useRef(false);
  useEffect(() => {
    if (!remaining) return;
    const timer = setTimeout(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);
  const request = useActionForm({
    schema: requestCodeSchema,
    action: requestCodeAction,
    onSuccess(data) {
      setEmail(data.email);
      setRemaining(AUTH.resendSeconds);
    },
  });
  const verify = useActionForm({
    schema: verifyCodeSchema,
    action: verifyCodeAction,
    onSuccess(data) {
      window.location.replace(
        getPathname({ locale, href: data.isNewUser ? "/welcome" : "/profile" }),
      );
    },
  });
  return (
    <div className="flex flex-col gap-3">
      <form
        {...request.formProps}
        className="flex flex-col gap-3 rounded-md bg-card p-4"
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
        <FormAlert message={request.formError} />
        <Button {...request.submitProps} disabled={request.pending || remaining > 0} size="md">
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
        <form {...verify.formProps} className="flex flex-col gap-3 rounded-md bg-card p-4">
          <h2 className="font-display text-h3 font-extrabold">{labels.codeTitle}</h2>
          <p className="text-small text-muted-foreground">{labels.sent}</p>
          <input type="hidden" name="email" value={email} />
          <label {...verify.labelProps("code")} className="text-small font-semibold">
            {labels.code}
          </label>
          <Input
            {...verify.controlProps("code")}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            dir="ltr"
            className="text-center font-display text-h2 tracking-widest"
          />
          <p {...verify.errorProps("code")} className="text-small text-destructive">
            {verify.fieldError("code")}
          </p>
          <FormAlert message={verify.formError} />
          <Button {...verify.submitProps}>
            {verify.pending ? labels.verifying : labels.verify}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setEmail(undefined);
              setRemaining(0);
            }}
          >
            {labels.changeEmail}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
