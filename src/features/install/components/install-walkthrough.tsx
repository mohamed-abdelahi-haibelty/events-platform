"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import type { InstallTrigger } from "@/lib/pwa/install-events";
import { hasInstallPrompt, onInstallPromptAvailable } from "@/lib/pwa/install-prompt";
import { isStandalone } from "@/lib/pwa/platform";
import { recordInstallEvent } from "../lib/analytics";
import { markOfferDismissed, markOfferShown } from "../lib/browser-state";
import { escapeHref, type Guide } from "../lib/guide-steps";
import { requestNativeInstall } from "../lib/native-prompt";
import type { DemoLabels } from "./install-demo";

// Loaded after paint: the drawn screens are not needed for the first render of the
// static install page, and its initial JavaScript is budgeted. The placeholder keeps
// the demo's height (`DEMO_HEIGHT`), so nothing moves when it arrives.
const InstallDemo = dynamic(() => import("./install-demo").then((module) => module.InstallDemo), {
  ssr: false,
  loading: () => <div aria-hidden className="min-h-[29rem]" />,
});

export type WalkthroughLabels = DemoLabels & {
  install: string;
  openInSafari: string;
  openInChrome: string;
  manual: string;
  desktopStep: string;
};

/** Whether the browser currently offers its one-tap install (Chromium). */
function useNativeInstall() {
  const [native, setNative] = useState(false);
  useEffect(() => {
    if (isStandalone()) return;
    const stop = onInstallPromptAvailable(() => setNative(true));
    const installed = () => setNative(false);
    window.addEventListener("appinstalled", installed);
    return () => {
      stop();
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  return [native, setNative] as const;
}

/**
 * One device's way to install: the browser's own install button when it has one, a
 * one-tap jump out of an in-app browser, and the animated demo of the manual steps.
 */
export function InstallWalkthrough({
  guide,
  labels,
  guideHref,
  trigger,
  classes,
  reserveNativeSpace = false,
}: {
  guide: Guide;
  labels: WalkthroughLabels;
  /** The install guide's path in this locale, where an in-app visitor is sent. */
  guideHref: string;
  trigger: InstallTrigger;
  classes: { primary: string };
  /** Keep the install button's space before the browser offers it (static pages). */
  reserveNativeSpace?: boolean;
}) {
  const [native, setNative] = useNativeInstall();
  const nativeKinds = guide.kind === "android" || guide.kind === "desktop";

  async function install() {
    if (!hasInstallPrompt()) {
      setNative(false);
      return;
    }
    markOfferShown();
    recordInstallEvent("install_offer_shown", { variant: "native_prompt", trigger });
    const outcome = await requestNativeInstall();
    setNative(false);
    if (outcome === "accepted") recordInstallEvent("install_offer_accepted", {});
    if (outcome === "dismissed") {
      markOfferDismissed();
      recordInstallEvent("install_offer_dismissed", {});
    }
  }

  const url = new URL(guideHref, process.env.NEXT_PUBLIC_APP_URL ?? "https://localhost").href;
  return (
    <div className="flex flex-col gap-4">
      {guide.kind === "desktop" ? <p className="text-sm">{labels.desktopStep}</p> : null}
      {nativeKinds && (native || reserveNativeSpace) ? (
        // The prompt can arrive after paint: on the page the button keeps its space
        // meanwhile, so showing it moves nothing below.
        <button
          type="button"
          className={native ? classes.primary : `${classes.primary} invisible`}
          disabled={!native}
          onClick={install}
        >
          {labels.install}
        </button>
      ) : null}
      {guide.kind === "inApp" ? (
        <a href={escapeHref(guide.browser, url)} className={classes.primary}>
          {guide.browser === "safari" ? labels.openInSafari : labels.openInChrome}
        </a>
      ) : null}
      {guide.steps.length > 0 ? (
        <>
          {guide.kind === "inApp" || native || (nativeKinds && reserveNativeSpace) ? (
            // Kept (invisible) with the reserved button, so the page below never moves.
            <p
              className={`text-center text-small text-muted-foreground ${
                guide.kind === "inApp" || native ? "" : "invisible"
              }`}
            >
              {labels.manual}
            </p>
          ) : null}
          <InstallDemo guide={guide} labels={labels} />
        </>
      ) : null}
    </div>
  );
}
