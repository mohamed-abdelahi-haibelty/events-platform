"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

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
import { shouldOffer } from "../lib/prompt-state";
import type { NativeInstallLabels } from "./native-install-sheet";

const NativeInstallSheet = dynamic(
  () => import("./native-install-sheet").then((module) => module.NativeInstallSheet),
  { ssr: false },
);

export function InstallOffer({ labels }: { labels: NativeInstallLabels }) {
  const [open, setOpen] = useState(false);

  const earned = useRef<boolean | null>(null);
  useEffect(() => {
    earned.current ??= !hasRegisteredOnDevice();
    if (!earned.current) return;
    markRegisteredOnDevice();
    const platform = getPlatform();
    return onInstallPromptAvailable(() => {
      const variant = shouldOffer(
        {
          platform,
          isStandalone: isStandalone(),
          trigger: "registration",
          ...readOfferHistory(),
        },
        Date.now(),
      );
      if (variant !== "native_prompt" && variant !== "desktop_hint") return;
      if (document.querySelector('[aria-modal="true"]')) return;
      markOfferShown();
      setOpen(true);
      recordInstallEvent("install_offer_shown", {
        variant: "native_prompt",
        trigger: "registration",
      });
    });
  }, []);

  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener("appinstalled", close);
    return () => window.removeEventListener("appinstalled", close);
  }, []);

  if (!open) return null;
  return (
    <NativeInstallSheet
      labels={labels}
      onOutcome={(outcome) => {
        setOpen(false);
        if (outcome === "dismissed") {
          markOfferDismissed();
          recordInstallEvent("install_offer_dismissed", {});
        }
        if (outcome === "accepted") recordInstallEvent("install_offer_accepted", {});
      }}
    />
  );
}
