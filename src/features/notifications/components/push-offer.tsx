"use client";

import { BellRingIcon, ShareIcon, SmartphoneIcon, SquarePlusIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";

import { notify } from "@/components/notify";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { track } from "@/lib/analytics/track";
import { promptFor, type PromptTrigger, type PromptView } from "@/lib/push/prompt";

import { subscribePushAction } from "../actions";

export type PushOfferContext = {
  publicKey: string | null;
  dismissCount: number;
  dismissedAt: string | null;
};
export type PushOfferSource = "registration" | "settings" | "bell";

type View = Exclude<PromptView, "none"> | "declined" | "failed";

const SHEET = "lg:mx-auto lg:mb-8 lg:max-w-lg lg:rounded-xl";

/**
 * Our own sheet before the browser's question: it says what we send, and only its
 * "Activer" button asks the browser. "Pas maintenant" closes it and nothing else
 * changes. After a registration it opens by itself (see `promptFor`); elsewhere the
 * parent opens it with `requested`.
 */
export function PushOffer({
  source,
  trigger,
  context,
  requested = 0,
  onSubscribed,
}: {
  source: PushOfferSource;
  trigger: Exclude<PromptTrigger, "visit">;
  context: PushOfferContext;
  /** Incremented by the parent's "Activer" (trigger `request`). */
  requested?: number;
  onSubscribed?: () => void;
}) {
  const t = useTranslations("notifications");
  const common = useTranslations("common");
  const locale = useLocale();
  const [view, setView] = useState<View | null>(null);
  const [pending, startTransition] = useTransition();

  // The automatic offer runs once per screen, even if the page data refreshes.
  const offered = useRef(false);

  useEffect(() => {
    if (!context.publicKey || (trigger === "request" && requested === 0)) return;
    if (trigger === "registration" && offered.current) return;
    let active = true;
    void (async () => {
      const client = await import("@/lib/pwa/push-client");
      const subscription = await client.currentPushSubscription();
      const next = promptFor(
        trigger,
        await client.pushReadiness(),
        {
          permission: client.pushPermission(),
          subscribed: subscription !== null,
          dismissCount: context.dismissCount,
          dismissedAt: context.dismissedAt ? new Date(context.dismissedAt) : null,
        },
        new Date(),
      );
      if (!active || next === "none") return;
      offered.current = true;
      setView(next);
      track("push_prompt_shown", { source });
    })();
    return () => {
      active = false;
    };
  }, [context, trigger, requested, source]);

  function close() {
    setView(null);
  }

  function notNow() {
    track("push_prompt_dismissed", { source });
    // Recorded before closing: the page stays as it is until the choice is saved.
    startTransition(async () => {
      if (trigger === "registration")
        await fetch("/api/notifications/prompt-dismissed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }).catch(() => undefined);
      close();
    });
  }

  function enable() {
    const publicKey = context.publicKey;
    if (!publicKey) return;
    startTransition(async () => {
      const { subscribeThisDevice } = await import("@/lib/pwa/push-client");
      const outcome = await subscribeThisDevice(publicKey);
      if (outcome.status === "denied") {
        track("push_permission_denied", { source });
        setView("declined");
        return;
      }
      if (outcome.status === "dismissed") {
        close();
        return;
      }
      if (outcome.status === "failed") {
        setView("failed");
        return;
      }
      const result = await subscribePushAction(
        {
          subscription: outcome.subscription,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        locale,
      );
      if (!result.ok) {
        setView("failed");
        return;
      }
      track("push_prompt_accepted", { source });
      close();
      notify.success(t("sheet.enabled"));
      onSubscribed?.();
    });
  }

  return (
    <Sheet open={view !== null} onOpenChange={(open) => (open ? undefined : close())}>
      <SheetContent className={SHEET} data-testid="push-offer">
        {view === "sheet" ? (
          <div className="flex flex-col gap-4">
            <span className="flex size-12 items-center justify-center rounded-full bg-brand-lime">
              <BellRingIcon aria-hidden className="size-6" />
            </span>
            <SheetTitle className="font-display text-h2 font-extrabold">
              {t("sheet.title")}
            </SheetTitle>
            <SheetDescription className="text-body text-muted-foreground">
              {t("sheet.text")}
            </SheetDescription>
            <div className="flex flex-col gap-2">
              <Button width="full" disabled={pending} onClick={enable}>
                {t("sheet.enable")}
              </Button>
              <Button variant="secondary" width="full" className="bg-muted" onClick={notNow}>
                {t("sheet.notNow")}
              </Button>
            </div>
            <p className="text-center text-small text-muted-foreground">{t("sheet.emailNote")}</p>
          </div>
        ) : null}
        {view === "ios" ? (
          <div className="flex flex-col gap-4">
            <span className="flex size-12 items-center justify-center rounded-full bg-brand-sky">
              <SmartphoneIcon aria-hidden className="size-6" />
            </span>
            <SheetTitle className="font-display text-h2 font-extrabold">
              {t("ios.title")}
            </SheetTitle>
            <SheetDescription className="text-body text-muted-foreground">
              {t("ios.text")}
            </SheetDescription>
            <ol className="flex flex-col gap-2">
              {(
                [
                  [ShareIcon, t("ios.step1")],
                  [SquarePlusIcon, t("ios.step2")],
                  [BellRingIcon, t("ios.step3", { appName: common("appName") })],
                ] as const
              ).map(([Icon, text], index) => (
                <li key={text} className="flex items-center gap-3 rounded-md bg-muted p-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-small font-bold text-primary-foreground">
                    {index + 1}
                  </span>
                  <span className="flex-1 text-small font-semibold">{text}</span>
                  <Icon aria-hidden className="size-5 shrink-0" />
                </li>
              ))}
            </ol>
            <div className="flex flex-col gap-2">
              <Button width="full" onClick={close}>
                {t("ios.understood")}
              </Button>
              <Button variant="secondary" width="full" className="bg-muted" onClick={notNow}>
                {t("sheet.notNow")}
              </Button>
            </div>
          </div>
        ) : null}
        {view === "declined" || view === "blocked" || view === "failed" ? (
          <div className="flex flex-col gap-4" role="status">
            <SheetTitle className="font-display text-h2 font-extrabold">
              {view === "blocked" ? t("settings.blockedTitle") : t("sheet.declinedTitle")}
            </SheetTitle>
            <SheetDescription className="text-body text-muted-foreground">
              {view === "blocked"
                ? t("settings.blockedText")
                : view === "failed"
                  ? t("sheet.failed")
                  : t("sheet.declined")}
            </SheetDescription>
            <Button width="full" onClick={close}>
              {t("ios.understood")}
            </Button>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
