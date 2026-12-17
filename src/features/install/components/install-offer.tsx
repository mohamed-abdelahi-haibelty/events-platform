"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import type { InstallVariant } from "@/lib/pwa/install-events";
import { onInstallPromptAvailable } from "@/lib/pwa/install-prompt";
import { getPlatform, isStandalone } from "@/lib/pwa/platform";
import { recordInstallEvent } from "../lib/analytics";
import { markOfferDismissed, markOfferShown, readOfferHistory } from "../lib/browser-state";
import { openInstallGuide } from "../lib/guide-request";
import { shouldOffer } from "../lib/prompt-state";
import type { NativeInstallLabels } from "./native-install-sheet";

const NativeInstallSheet = dynamic(
  () => import("./native-install-sheet").then((module) => module.NativeInstallSheet),
  { ssr: false },
);

/**
 * The offer after a first registration: Chromium's one-tap install sheet, or on other
 * browsers the animated guide (the dialog the root layout hosts).
 */
export function InstallOffer({ labels }: { labels: NativeInstallLabels }) {
  const [variant, setVariant] = useState<InstallVariant | null>(null);

  useEffect(() => {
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
      recordInstallEvent("install_offer_shown", { variant: candidate, trigger: "registration" });
      if (candidate === "native_prompt") setVariant(candidate);
      else
        openInstallGuide({
          trigger: "registration",
          onClose: () => {
            markOfferDismissed();
            recordInstallEvent("install_offer_dismissed", {});
          },
        });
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

  if (variant !== "native_prompt") return null;
  return (
    <div data-install-sheet>
      <NativeInstallSheet
        labels={labels}
        onOutcome={(outcome) => {
          if (outcome === "dismissed") dismiss();
          else setVariant(null);
          if (outcome === "accepted") recordInstallEvent("install_offer_accepted", {});
        }}
      />
    </div>
  );
}
