"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

import type { InstallVariant } from "@/lib/pwa/install-events";
import { onInstallPromptAvailable } from "@/lib/pwa/install-prompt";
import { getPlatform, isStandalone } from "@/lib/pwa/platform";
import { recordInstallEvent } from "../lib/analytics";
import {
  hasRegisteredOnDevice,
  markOfferDismissed,
  markOfferShown,
  markRegisteredOnDevice,
  readOfferHistory,
} from "../lib/browser-state";
import { installDevice } from "../lib/device";
import { shouldOffer } from "../lib/prompt-state";
import type { GuideLabels } from "./install-guide";
import type { NativeInstallLabels } from "./native-install-sheet";

const NativeInstallSheet = dynamic(
  () => import("./native-install-sheet").then((module) => module.NativeInstallSheet),
  { ssr: false },
);

const GuideSheet = dynamic(() => import("./guide-sheet").then((module) => module.GuideSheet), {
  ssr: false,
});

export function InstallOffer({
  labels,
  href,
}: {
  labels: NativeInstallLabels & GuideLabels & { gotIt: string };
  href: string;
}) {
  const [variant, setVariant] = useState<InstallVariant | null>(null);
  const earned = useRef<boolean | null>(null);

  useEffect(() => {
    earned.current ??= !hasRegisteredOnDevice();
    if (!earned.current) return;
    markRegisteredOnDevice();
    const platform = getPlatform();

    function offer(nativeAvailable: boolean) {
      const next = shouldOffer(
        {
          platform,
          isStandalone: isStandalone(),
          trigger: "registration",
          ...readOfferHistory(),
        },
        Date.now(),
      );
      if (next === "none" || document.querySelector('[aria-modal="true"]')) return;
      const candidate = next === "desktop_hint" ? "native_prompt" : next;
      if (candidate === "native_prompt" && !nativeAvailable) return;
      markOfferShown();
      setVariant(candidate);
      recordInstallEvent("install_offer_shown", { variant: candidate, trigger: "registration" });
    }

    offer(false);
    return onInstallPromptAvailable(() => offer(true));
  }, []);

  useEffect(() => {
    const close = () => setVariant(null);
    window.addEventListener("appinstalled", close);
    return () => window.removeEventListener("appinstalled", close);
  }, []);

  function dismiss() {
    setVariant(null);
    markOfferDismissed();
    recordInstallEvent("install_offer_dismissed", {});
  }

  if (variant === "ios_guide" || variant === "open_in_browser_guide") {
    return (
      <GuideSheet
        variant={variant}
        device={installDevice()}
        labels={labels}
        href={href}
        onClose={dismiss}
      />
    );
  }
  if (variant !== "native_prompt") return null;
  return (
    <NativeInstallSheet
      labels={labels}
      onOutcome={(outcome) => {
        if (outcome === "dismissed") dismiss();
        else setVariant(null);
        if (outcome === "accepted") recordInstallEvent("install_offer_accepted", {});
      }}
    />
  );
}
