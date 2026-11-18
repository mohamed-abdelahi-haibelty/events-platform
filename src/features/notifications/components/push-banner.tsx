"use client";

import { BellOffIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

import { PushOffer, type PushOfferContext, type PushOfferSource } from "./push-offer";

/**
 * "Notifications are off on this device" with "Activer", shown only where this browser
 * can receive them, has not refused them and has no subscription yet.
 */
export function PushBanner({
  context,
  source,
  text,
}: {
  context: PushOfferContext;
  source: PushOfferSource;
  text: string;
}) {
  const t = useTranslations("notifications");
  const [visible, setVisible] = useState(false);
  const [requested, setRequested] = useState(0);

  useEffect(() => {
    if (!context.publicKey) return;
    let active = true;
    void import("@/lib/pwa/push-client").then(async (client) => {
      const support = await client.pushReadiness();
      const offer =
        support === "ios-install" ||
        (support === "supported" &&
          client.pushPermission() !== "denied" &&
          (await client.currentPushSubscription()) === null);
      if (active) setVisible(offer);
    });
    return () => {
      active = false;
    };
  }, [context.publicKey]);

  if (!visible) return null;
  return (
    <div
      className="flex items-center gap-3 rounded-md bg-brand-peach p-4"
      data-testid="push-banner"
    >
      <BellOffIcon aria-hidden className="size-5 shrink-0" />
      <p className="flex-1 text-small font-semibold">{text}</p>
      <Button size="md" onClick={() => setRequested((value) => value + 1)}>
        {t("enable")}
      </Button>
      <PushOffer
        source={source}
        trigger="request"
        context={context}
        requested={requested}
        onSubscribed={() => setVisible(false)}
      />
    </div>
  );
}
