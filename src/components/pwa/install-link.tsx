"use client";

import type { ReactNode } from "react";

import { Link } from "@/lib/i18n/navigation";
import type { InstallTrigger } from "@/lib/pwa/install-events";
import { hasInstallPrompt } from "@/lib/pwa/install-prompt";
import { getPlatform, isStandalone } from "@/lib/pwa/platform";
import { recordInstallEvent } from "@/features/install/lib/analytics";
import { markOfferDismissed, markOfferShown } from "@/features/install/lib/browser-state";
import { openInstallGuide } from "@/features/install/lib/guide-request";
import { requestNativeInstall } from "@/features/install/lib/native-prompt";

/**
 * The way to install from anywhere: the browser's own prompt when it has one, the
 * animated guide in a dialog on phones and tablets, and the install page on a computer
 * (its code opens the guide on the phone) or when the app already runs installed.
 */
export function InstallLink({
  className,
  children,
  trigger = "menu",
}: {
  className: string;
  children: ReactNode;
  trigger?: InstallTrigger;
}) {
  return (
    <Link
      href="/install"
      prefetch={false}
      className={className}
      onClick={async (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const menu = event.currentTarget.closest("details");
        if (menu) menu.open = false;
        if (isStandalone()) return;
        if (!hasInstallPrompt()) {
          if (getPlatform() === "desktop") return;
          event.preventDefault();
          openInstallGuide({ trigger });
          return;
        }
        event.preventDefault();
        const href = event.currentTarget.href;
        markOfferShown();
        recordInstallEvent("install_offer_shown", { variant: "native_prompt", trigger });
        const outcome = await requestNativeInstall();
        if (outcome === "accepted") recordInstallEvent("install_offer_accepted", {});
        else if (outcome === "dismissed") {
          markOfferDismissed();
          recordInstallEvent("install_offer_dismissed", {});
        } else window.location.assign(href);
      }}
    >
      {children}
    </Link>
  );
}
