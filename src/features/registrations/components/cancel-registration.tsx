"use client";

import { BellOffIcon, CircleCheckIcon, QrCodeIcon, TicketIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { createContext, use, useState, useTransition, type ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { Locale } from "@/lib/config";
import { Link, useRouter } from "@/lib/i18n/navigation";

import { cancelRegistrationAction } from "../actions";

/** `changed`: this action cancelled it (and already re-rendered the page). */
type Outcome = { eventSlug: string; registerAgain: boolean; changed: boolean };

const OutcomeContext = createContext<(outcome: Outcome) => void>(() => undefined);

// From lg the sheet is a dialog centred on the page, without the grab handle.
const SHEET =
  "lg:inset-0 lg:m-auto lg:h-fit lg:w-120 lg:max-w-[calc(100%-2rem)] lg:rounded-3xl lg:p-6.5 lg:[&>span[aria-hidden]:first-child]:hidden";
const FULL_ON_PHONES = "lg:w-auto";
const KEEP = "lg:w-auto lg:bg-muted";

/**
 * Shows the outcome of a cancellation ("Register again" while the event still takes
 * registrations). It sits above the page content: the action refreshes the page, which
 * removes the cancel button that started it, so the outcome must not live inside it.
 */
export function CancelOutcomeProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("cancelRegistration");
  const router = useRouter();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  function close() {
    // Cancelled elsewhere meanwhile: this page may still offer cancelling, so reload it.
    if (outcome && !outcome.changed) router.refresh();
    setOutcome(null);
  }

  return (
    <OutcomeContext value={setOutcome}>
      {children}
      <Sheet open={outcome !== null} onOpenChange={(open) => (open ? undefined : close())}>
        <SheetContent closeLabel={t("close")} className={SHEET}>
          {outcome ? (
            <div className="flex flex-col gap-4" role="status" data-testid="cancel-done">
              <CircleCheckIcon aria-hidden className="size-10 text-success" />
              <SheetTitle className="pe-12 font-display text-h3 font-extrabold">
                {t("doneTitle")}
              </SheetTitle>
              <SheetDescription className="text-body">{t("doneBody")}</SheetDescription>
              <div className="flex flex-col gap-2">
                {outcome.registerAgain ? (
                  <Link
                    href={{
                      pathname: "/events/[slug]/register",
                      params: { slug: outcome.eventSlug },
                    }}
                    className={buttonVariants({ width: "full" })}
                  >
                    {t("again")}
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={close}
                  className={buttonVariants({ variant: "secondary", width: "full" })}
                >
                  {t("close")}
                </button>
              </div>
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </OutcomeContext>
  );
}

type Props = {
  cardToken: string;
  eventTitle: string;
  eventSlug: string;
  /**
   * `sheet`: a trigger button opening the confirmation (account list, card page);
   * `inline`: the confirmation itself (the page the email links to).
   */
  mode: "sheet" | "inline";
  /** The trigger's visible text, accessible name and style (sheet mode). */
  trigger?: { label: string; name: string; className: string };
  /** Where "Keep my place" leads (inline mode). */
  keepHref?: "/registrations";
};

/**
 * Cancelling a registration: the consequences, then `cancelRegistrationAction`. The
 * outcome is shown by `CancelOutcomeProvider`, which must wrap the page. Offline,
 * nothing is sent and the person is told why; a refusal is shown in place.
 */
export function CancelRegistration({
  cardToken,
  eventTitle,
  eventSlug,
  mode,
  trigger,
  keepHref,
}: Props) {
  const t = useTranslations("cancelRegistration");
  const locale = useLocale() as Locale;
  const showOutcome = use(OutcomeContext);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function confirm() {
    if (!navigator.onLine) {
      setError(t("offline"));
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await cancelRegistrationAction({ cardToken }, locale);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setOpen(false);
      showOutcome({
        eventSlug,
        registerAgain: result.data.registerAgain,
        changed: result.data.cancelled,
      });
    });
  }

  const inSheet = mode === "sheet";
  const body = (
    <div className="flex flex-col gap-4">
      {inSheet ? (
        <SheetTitle className="pe-12 font-display text-h3 font-extrabold lg:text-[26px] lg:leading-tight">
          {t("title")}
        </SheetTitle>
      ) : (
        <h2 className="font-display text-h3 font-extrabold lg:text-[26px] lg:leading-tight">
          {t("title")}
        </h2>
      )}
      {inSheet ? (
        <SheetDescription className="text-body lg:sr-only">
          {t("intro", { title: eventTitle })}
        </SheetDescription>
      ) : (
        <p className="text-body text-muted-foreground">{t("intro", { title: eventTitle })}</p>
      )}
      <ul className="flex flex-col gap-2.5 rounded-lg bg-muted p-4 text-small font-medium lg:gap-3.5 lg:bg-transparent lg:p-0 lg:text-body lg:font-normal">
        <li className="flex items-start gap-2.5">
          <TicketIcon aria-hidden className="mt-0.5 size-4 shrink-0 lg:size-5" />
          {t("place")}
        </li>
        <li className="flex items-start gap-2.5">
          <QrCodeIcon aria-hidden className="mt-0.5 size-4 shrink-0 lg:size-5" />
          {t("code")}
        </li>
        <li className="flex items-start gap-2.5">
          <BellOffIcon aria-hidden className="mt-0.5 size-4 shrink-0 lg:size-5" />
          {t("reminders")}
        </li>
      </ul>
      {error ? (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-small font-semibold">
          {error}
        </p>
      ) : null}
      {/* Phones: confirm on top. Desktop: one row ending with confirm, as dialogs do. */}
      <div className="flex flex-col gap-2 lg:flex-row-reverse lg:justify-start lg:gap-2.5 lg:pt-1">
        <button
          type="button"
          onClick={confirm}
          disabled={pending}
          aria-busy={pending}
          className={buttonVariants({
            variant: "destructive",
            width: "full",
            className: FULL_ON_PHONES,
          })}
        >
          {pending ? t("pending") : t("confirm")}
        </button>
        {inSheet ? (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={buttonVariants({
              variant: "secondary",
              width: "full",
              className: KEEP,
            })}
          >
            {t("keep")}
          </button>
        ) : keepHref ? (
          <Link
            href={keepHref}
            className={buttonVariants({
              variant: "secondary",
              width: "full",
              className: KEEP,
            })}
          >
            {t("keep")}
          </Link>
        ) : null}
      </div>
    </div>
  );

  if (!inSheet) return <section>{body}</section>;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<button type="button" className={trigger?.className} aria-label={trigger?.name} />}
      >
        {trigger?.label}
      </SheetTrigger>
      <SheetContent closeLabel={t("close")} className={SHEET}>
        {body}
      </SheetContent>
    </Sheet>
  );
}
