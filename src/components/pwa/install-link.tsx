"use client";

import type { ReactNode } from "react";

import { Link } from "@/lib/i18n/navigation";
import { hasInstallPrompt } from "@/lib/pwa/install-prompt";
import { isStandalone } from "@/lib/pwa/platform";
import { recordInstallEvent } from "@/features/install/lib/analytics";
import { markOfferDismissed, markOfferShown } from "@/features/install/lib/browser-state";
import { requestNativeInstall } from "@/features/install/lib/native-prompt";

export function InstallLink({ className, children }: { className: string; children: ReactNode }) {
  return (
    <Link
      href="/install"
      prefetch={false}
      className={className}
      onClick={async (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const menu = event.currentTarget.closest("details");
        if (menu) menu.open = false;
        if (isStandalone() || !hasInstallPrompt()) return;
        event.preventDefault();
        const href = event.currentTarget.href;
        markOfferShown();
        recordInstallEvent("install_offer_shown", { variant: "native_prompt", trigger: "menu" });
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
