"use client";

import { useEffect, useRef } from "react";

import { captureInstallPrompt } from "@/lib/pwa/install-prompt";
import { isStandalone } from "@/lib/pwa/platform";
import { recordInstallEvent } from "../lib/analytics";
import { countInstallVisit, markInstalled } from "../lib/browser-state";

export function InstallRuntime({ celebration }: { celebration: string }) {
  const launched = useRef(false);
  useEffect(() => {
    const stop = captureInstallPrompt();
    countInstallVisit();

    function installed() {
      if (!markInstalled()) return;
      recordInstallEvent("app_installed", {});
      void import("sonner").then(({ toast }) => toast.success(celebration));
    }

    window.addEventListener("appinstalled", installed);
    if (!launched.current && isStandalone()) {
      launched.current = true;
      markInstalled();
      recordInstallEvent("app_launched_standalone", {});
    }
    return () => {
      stop();
      window.removeEventListener("appinstalled", installed);
    };
  }, [celebration]);
  return null;
}
