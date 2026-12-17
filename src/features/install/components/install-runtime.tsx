"use client";

import { useEffect } from "react";

import { captureInstallPrompt } from "@/lib/pwa/install-prompt";
import { isStandalone } from "@/lib/pwa/platform";
import { recordInstallEvent } from "../lib/analytics";
import {
  countInstallVisit,
  markInstalled,
  markOfflineTipShown,
  markStandaloneLaunch,
} from "../lib/browser-state";
import { InstallGuideHost } from "./install-guide-host";
import type { GuideDialogLabels } from "./install-guide-dialog";

export function InstallRuntime({
  celebration,
  offlineTip,
  guide,
  guideHref,
}: {
  celebration: string;
  offlineTip: string;
  guide: GuideDialogLabels;
  guideHref: string;
}) {
  useEffect(() => {
    const stop = captureInstallPrompt();
    countInstallVisit();

    function installed() {
      if (!markInstalled()) return;
      recordInstallEvent("app_installed", {});
      void import("sonner").then(({ toast }) => toast.success(celebration));
    }

    window.addEventListener("appinstalled", installed);
    if (isStandalone() && markStandaloneLaunch()) {
      markInstalled();
      recordInstallEvent("app_launched_standalone", {});
      if (markOfflineTipShown()) void import("sonner").then(({ toast }) => toast.info(offlineTip));
    }
    return () => {
      stop();
      window.removeEventListener("appinstalled", installed);
    };
  }, [celebration, offlineTip]);
  return <InstallGuideHost labels={guide} guideHref={guideHref} />;
}
