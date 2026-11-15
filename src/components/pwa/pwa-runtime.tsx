"use client";

import { useEffect } from "react";

import { afterInteractive } from "@/lib/observability/after-interactive";
import { isServiceWorkerEnabled } from "@/lib/pwa/environment";
import { captureInstallPrompt } from "@/lib/pwa/install-prompt";
import type { ServiceWorkerLabels } from "./service-worker";

/**
 * Mounted once in the root layout. Only this loader is in the first-load bundle: the
 * registration and update flow load after the page is interactive.
 */
export function PwaRuntime({ labels }: { labels: ServiceWorkerLabels }) {
  // Captured on hydration: the browser may offer installation before the worker loads.
  useEffect(() => captureInstallPrompt(), []);
  useEffect(() => {
    if (!isServiceWorkerEnabled(process.env.NEXT_PUBLIC_APP_ENV) || !("serviceWorker" in navigator))
      return;
    return afterInteractive(() => {
      import("./service-worker")
        .then(({ registerServiceWorker }) => registerServiceWorker(labels))
        .catch(() => {
          // Browsers refuse workers offline, in some private modes and under policy:
          // the site works without one. The deployment smoke test catches a broken worker.
          console.warn("service_worker_unavailable");
        });
    });
  }, [labels]);
  return null;
}
