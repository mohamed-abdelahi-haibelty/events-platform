"use client";

import { BellRingIcon, ShareIcon, SmartphoneIcon, SquarePlusIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";

import { notify } from "@/components/notify";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { track } from "@/lib/analytics/track";
import type { PushOfferSource } from "@/lib/push/categories";
import {
  clearOrganizerApplicationMarker,
  hasOrganizerApplicationMarker,
  hasSeenPushMilestone,
  markPushMilestoneSeen,
} from "@/lib/push/prompt-milestones";
import { promptFor, type PromptTrigger, type PromptView } from "@/lib/push/prompt";

import { subscribePushAction } from "../actions";

export type PushOfferContext = {
  publicKey: string | null;
  dismissCount: number;
  dismissedAt: string | null;
};
export type { PushOfferSource } from "@/lib/push/categories";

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
  milestoneId,
  onSubscribed,
}: {
  source: PushOfferSource;
  trigger: Exclude<PromptTrigger, "visit">;
  context: PushOfferContext;
  /** Incremented by the parent's "Activer" (trigger `request`). */
  requested?: number;
  milestoneId?: string;
  onSubscribed?: () => void;
}) {
  const t = useTranslations("notifications");
  const common = useTranslations("common");
  const locale = useLocale();
  const [view, setView] = useState<View | null>(null);
  const [pending, startTransition] = useTransition();

  // The automatic offer runs once per screen, even if the page data refreshes.
  const offered = useRef(false);
  const automatic = trigger !== "request";
  const application = source === "organizer_application";
  const milestoneKey = milestoneId ? `${source}:${milestoneId}` : null;

  useEffect(() => {
    if (!context.publicKey || (trigger === "request" && requested === 0)) return;
    if (automatic && offered.current) return;
    if (application && (!milestoneId || !hasOrganizerApplicationMarker(milestoneId))) return;
    if (!application && milestoneKey && hasSeenPushMilestone(milestoneKey)) return;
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
      if (!active) return;
      // The install feature owns automatic iOS setup after registration.
      if (
        source === "registration" &&
        (next === "ios" || document.querySelector("[data-install-sheet]"))
      )
        return;
      if (application && milestoneId) clearOrganizerApplicationMarker(milestoneId);
      if (next === "none") return;
      if (!application && milestoneKey) markPushMilestoneSeen(milestoneKey);
      offered.current = true;
      setView(next);
      track("push_prompt_shown", { source });
    })();
    return () => {
      active = false;
    };
  }, [application, automatic, context, milestoneId, milestoneKey, trigger, requested, source]);

  function close() {
    setView(null);
  }

  function notNow() {
    track("push_prompt_dismissed", { source });
    close();
    if (automatic)
      void fetch("/api/notifications/prompt-dismissed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        keepalive: true,
      }).catch(() => undefined);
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
        notNow();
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
    <Sheet
      open={view !== null}
      onOpenChange={(open) => {
        if (open) return;
        if (automatic && (view === "sheet" || view === "ios")) notNow();
        else close();
      }}
    >
      <SheetContent className={SHEET} data-testid="push-offer">
        {view === "sheet" ? (
          <div className="flex flex-col gap-4">
            <span className="flex size-12 items-center justify-center rounded-full bg-brand-lime">
              <BellRingIcon aria-hidden className="size-6" />
            </span>
            <SheetTitle className="font-display text-h2 font-extrabold">
              {trigger === "milestone" ? t("sheet.operationsTitle") : t("sheet.title")}
            </SheetTitle>
            <SheetDescription className="text-body text-muted-foreground">
              {source === "scan_invitation"
                ? t("sheet.scannerText")
                : source === "organizer_application" || source === "first_publication"
                  ? t("sheet.organizerText")
                  : t("sheet.text")}
            </SheetDescription>
            <div className="flex flex-col gap-2">
              <Button width="full" disabled={pending} onClick={enable}>
                {t("sheet.enable")}
              </Button>
              <Button variant="secondary" width="full" className="bg-muted" onClick={notNow}>
                {t("sheet.notNow")}
              </Button>
            </div>
            <p className="text-center text-small text-muted-foreground">
              {trigger === "milestone" ? t("sheet.operationsEmailNote") : t("sheet.emailNote")}
            </p>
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
              <Button width="full" onClick={automatic ? notNow : close}>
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
