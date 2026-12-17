"use client";

import { ArrowRightIcon, CheckIcon, LoaderCircleIcon, MailIcon, RotateCwIcon } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { VerificationCodeInput } from "@/components/forms/verification-code-input";
import { Logo } from "@/components/logo";
import { Turnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { track } from "@/lib/analytics/track";
import { AUTH, type Locale } from "@/lib/config";

import { requestCodeAction, verifyCodeAction } from "../actions";
import { suggestEmail } from "../lib/email-suggestion";
import { requestCodeSchema, verifyCodeSchema } from "../schemas";

/** How long the success moment stays before the destination opens. */
const SUCCESS_MS = { full: 900, reduced: 300 } as const;
/** Refusals that are about the digits typed, so the code boxes show them. */
const CODE_ERRORS = new Set(["CODE_INVALID", "CODE_EXPIRED"]);

/**
 * Passwordless sign-in in two steps that replace each other: the address (with a quiet
 * security check), then the code sent to it. The same code creates a new account.
 */
export function SignInForm({ siteKey, next }: { siteKey: string; next: string }) {
  const t = useTranslations("auth");
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const requestFormId = useId();
  const emailField = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState<string>();
  const [draft, setDraft] = useState("");
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [challenge, setChallenge] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [destination, setDestination] = useState<string>();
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
      setSuggestion(null);
      setRemaining(AUTH.resendSeconds);
    },
  });
  const verify = useActionForm({
    schema: verifyCodeSchema,
    action: async (input, locale) => {
      const result = await verifyCodeAction(input, locale);
      if (result.ok) {
        const { resetScannerSession } = await import("@/lib/pwa/offline-cache");
        await resetScannerSession();
      }
      return result;
    },
    onSuccess(data) {
      setDestination(data.destination);
    },
  });

  // A send pressed before the security check answered goes out as soon as it does.
  const requestForm = request.formProps.ref;
  useEffect(() => {
    if (waiting && token) requestForm.current?.requestSubmit();
  }, [waiting, token, requestForm]);

  // The success moment, then the destination (sooner under reduced motion).
  useEffect(() => {
    if (!destination) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(
      () => window.location.replace(destination),
      reduced ? SUCCESS_MS.reduced : SUCCESS_MS.full,
    );
    return () => clearTimeout(timer);
  }, [destination]);

  // Back to the address step: the field holds the address and takes focus.
  useEffect(() => {
    if (!email && draft) emailField.current?.focus();
  }, [email, draft]);

  const onCheckFailed = useCallback(() => {
    setWaiting(false);
    setCheckFailed(true);
  }, []);

  if (destination) {
    return (
      <div
        role="status"
        className="flex flex-col items-center gap-4 rounded-lg bg-accent px-5 py-10 text-center text-accent-foreground"
      >
        <Logo size={88} motion="pop" />
        <p className="font-display text-h2">{t("ready")}</p>
      </div>
    );
  }

  const codeRefused = Boolean(verify.fieldError("code")) || CODE_ERRORS.has(verify.errorCode ?? "");

  return (
    <div className="flex flex-col gap-3">
      <form
        {...request.formProps}
        id={requestFormId}
        onSubmit={(event) => {
          if (!token) {
            event.preventDefault();
            if (checkFailed || !request.validateFields(["email"])) return;
            setWaiting(true);
            return;
          }
          setWaiting(false);
          request.formProps.onSubmit(event);
        }}
        className={email ? "contents" : "flex flex-col gap-3 rounded-lg bg-card p-5"}
        onFocus={() => {
          if (!started.current) {
            track("sign_in_started", { locale });
            started.current = true;
          }
        }}
      >
        {email ? (
          <div className="flex min-h-14 items-center gap-3 rounded-lg bg-card py-2 ps-4 pe-2">
            <MailIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <bdi dir="ltr" className="min-w-0 flex-1 truncate text-body font-semibold">
              {email}
            </bdi>
            <input type="hidden" name="email" value={email} />
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setDraft(email);
                setEmail(undefined);
                setRemaining(0);
              }}
            >
              {t("changeEmail")}
            </Button>
          </div>
        ) : (
          <>
            <label {...request.labelProps("email")} className="text-small font-semibold">
              {t("email")}
            </label>
            <div className="relative" dir="ltr">
              <MailIcon
                aria-hidden
                className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                {...request.controlProps("email")}
                ref={emailField}
                type="email"
                autoComplete="email"
                inputMode="email"
                maxLength={254}
                defaultValue={draft}
                placeholder={t("emailPlaceholder")}
                dir="ltr"
                className="ps-12"
                onChange={() => {
                  setSuggestion(null);
                  request.clearFixedErrors();
                }}
                onBlur={(event) => setSuggestion(suggestEmail(event.currentTarget.value))}
              />
            </div>
            <p
              {...request.errorProps("email")}
              className="text-small text-destructive empty:hidden"
            >
              {request.fieldError("email")}
            </p>
            {suggestion ? (
              <p className="text-small text-muted-foreground">
                {t.rich("suggestion", {
                  email: suggestion,
                  fix: (chunks) => (
                    <button
                      type="button"
                      className="rounded-xs font-semibold text-foreground underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      onClick={() => {
                        if (emailField.current) emailField.current.value = suggestion;
                        setSuggestion(null);
                        request.clearFixedErrors();
                        emailField.current?.focus();
                      }}
                    >
                      <bdi dir="ltr">{chunks}</bdi>
                    </button>
                  ),
                })}
              </p>
            ) : null}
          </>
        )}
        <input type="hidden" name="turnstileToken" value={token} />
        <Turnstile
          key={challenge}
          siteKey={siteKey}
          locale={locale}
          action="sign-in"
          appearance="interaction-only"
          onToken={setToken}
          onError={onCheckFailed}
        />
        {email ? null : (
          <>
            <FormAlert message={request.formError} />
            <Button {...request.submitProps} disabled={request.pending || waiting}>
              {request.pending || waiting ? (
                <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
              ) : (
                <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
              )}
              {request.pending ? t("sending") : waiting ? t("checking") : t("send")}
            </Button>
          </>
        )}
      </form>
      {checkFailed ? (
        <div className="flex flex-col items-start gap-2">
          <FormAlert message={t("checkFailed")} className="self-stretch" />
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setCheckFailed(false);
              setToken("");
              setChallenge((value) => value + 1);
            }}
          >
            <RotateCwIcon aria-hidden />
            {t("retry")}
          </Button>
        </div>
      ) : null}
      {email ? (
        <>
          <form
            {...verify.formProps}
            className="flex flex-col gap-4 rounded-lg bg-card p-5 motion-safe:animate-tile-in"
          >
            <div className="flex flex-col gap-1.5">
              <h2 className="font-display text-h2">{t("codeTitle")}</h2>
              <p className="text-small text-pretty text-muted-foreground">
                {t.rich("sent", {
                  email,
                  address: (chunks) => (
                    <bdi dir="ltr" className="font-semibold break-all text-foreground">
                      {chunks}
                    </bdi>
                  ),
                })}
              </p>
            </div>
            <input type="hidden" name="email" value={email} />
            <input type="hidden" name="next" value={next} />
            <label {...verify.labelProps("code")} className="sr-only">
              {t("code")}
            </label>
            <VerificationCodeInput
              {...verify.controlProps("code")}
              aria-invalid={codeRefused || undefined}
              autoSubmit
            />
            <p {...verify.errorProps("code")} className="text-small text-destructive empty:hidden">
              {verify.fieldError("code")}
            </p>
            <FormAlert message={verify.formError} />
            <Button {...verify.submitProps}>
              {verify.pending ? (
                <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
              ) : (
                <CheckIcon aria-hidden />
              )}
              {verify.pending ? t("verifying") : t("verify")}
            </Button>
          </form>
          <div className="flex flex-col items-center gap-1 px-4 text-center">
            <p className="text-small text-pretty text-muted-foreground">{t("help")}</p>
            <FormAlert message={request.formError} className="self-stretch text-start" />
            <Button
              type="submit"
              form={requestFormId}
              variant="ghost"
              disabled={request.pending || waiting || remaining > 0}
              className="tabular-nums disabled:text-muted-foreground disabled:opacity-100"
            >
              {request.pending || waiting ? (
                <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
              ) : (
                <RotateCwIcon aria-hidden />
              )}
              {request.pending
                ? t("sending")
                : waiting
                  ? t("checking")
                  : remaining > 0
                    ? t("cooldown", { seconds: format.number(remaining) })
                    : t("resend")}
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}
