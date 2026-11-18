"use client";

import { CircleCheckIcon, QrCodeIcon, TicketIcon, BellOffIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition, type ReactNode } from "react";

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

type Props = {
  cardToken: string;
  eventTitle: string;
  eventSlug: string;
  /**
   * `sheet`: a trigger button opening the confirmation (account list, card page);
   * `inline`: the confirmation itself (the page the email links to).
   */
  mode: "sheet" | "inline";
  /** The trigger's visible text and its accessible name (sheet mode). */
  trigger?: { label: string; name: string; className: string };
  /** Where "Close" leads once done (inline mode). */
  closeHref?: "/registrations";
};

type Done = { registerAgain: boolean };

/**
 * Cancelling a registration: the consequences, then `cancelRegistrationAction`, then the
 * outcome in place (with "Register again" while the event still takes registrations).
 * Offline, nothing is sent and the person is told why. In a sheet, the page refreshes
 * when it closes, so the list or card then shows "Cancelled".
 */
export function CancelRegistration({
  cardToken,
  eventTitle,
  eventSlug,
  mode,
  trigger,
  closeHref,
}: Props) {
  const t = useTranslations("cancelRegistration");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);

  function confirm() {
    if (!navigator.onLine) {
      setError(t("offline"));
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await cancelRegistrationAction({ cardToken }, locale);
      if (result.ok) setDone({ registerAgain: result.data.registerAgain });
      else setError(result.error.message);
    });
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next && done) router.refresh();
  }

  const heading = (text: string) =>
    mode === "sheet" ? (
      <SheetTitle className="pe-12 font-display text-h3 font-extrabold">{text}</SheetTitle>
    ) : (
      <h2 className="font-display text-h3 font-extrabold">{text}</h2>
    );
  const description = (text: ReactNode) =>
    mode === "sheet" ? (
      <SheetDescription className="text-body">{text}</SheetDescription>
    ) : (
      <p className="text-body text-muted-foreground">{text}</p>
    );

  const body = done ? (
    <div className="flex flex-col gap-4" role="status" data-testid="cancel-done">
      <CircleCheckIcon aria-hidden className="size-10 text-success" />
      {heading(t("doneTitle"))}
      {description(t("doneBody"))}
      <div className="flex flex-col gap-2">
        {done.registerAgain ? (
          <Link
            href={{ pathname: "/events/[slug]/register", params: { slug: eventSlug } }}
            className={buttonVariants({ width: "full" })}
          >
            {t("again")}
          </Link>
        ) : null}
        {mode === "sheet" ? (
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className={buttonVariants({ variant: "secondary", width: "full" })}
          >
            {t("close")}
          </button>
        ) : closeHref ? (
          <Link
            href={closeHref}
            className={buttonVariants({ variant: "secondary", width: "full" })}
          >
            {t("back")}
          </Link>
        ) : null}
      </div>
    </div>
  ) : (
    <div className="flex flex-col gap-4">
      {heading(t("title"))}
      {description(t("intro", { title: eventTitle }))}
      <ul className="flex flex-col gap-2.5 rounded-lg bg-muted p-4 text-small font-medium">
        <li className="flex items-start gap-2.5">
          <TicketIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("place")}
        </li>
        <li className="flex items-start gap-2.5">
          <QrCodeIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("code")}
        </li>
        <li className="flex items-start gap-2.5">
          <BellOffIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("reminders")}
        </li>
      </ul>
      {error ? (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-small font-semibold">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={confirm}
          disabled={pending}
          aria-busy={pending}
          className={buttonVariants({ variant: "destructive", width: "full" })}
        >
          {pending ? t("pending") : t("confirm")}
        </button>
        {mode === "sheet" ? (
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className={buttonVariants({ variant: "secondary", width: "full" })}
          >
            {t("keep")}
          </button>
        ) : closeHref ? (
          <Link
            href={closeHref}
            className={buttonVariants({ variant: "secondary", width: "full" })}
          >
            {t("keep")}
          </Link>
        ) : null}
      </div>
    </div>
  );

  if (mode === "inline") return <section aria-live="polite">{body}</section>;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger
        render={<button type="button" className={trigger?.className} aria-label={trigger?.name} />}
      >
        {trigger?.label}
      </SheetTrigger>
      <SheetContent
        closeLabel={t("close")}
        className="lg:mx-auto lg:mb-8 lg:max-w-lg lg:rounded-xl"
      >
        {body}
      </SheetContent>
    </Sheet>
  );
}
