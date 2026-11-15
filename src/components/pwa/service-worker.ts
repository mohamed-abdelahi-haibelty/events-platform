import { toast } from "sonner";

import { postToWorker } from "@/lib/pwa/worker-channel";
import { canReloadNow, whenReloadAllowed } from "@/lib/pwa/reload-guard";

export type ServiceWorkerLabels = {
  updateReady: string;
  refresh: string;
  updateWaiting: string;
  stale: string;
};

/** Browsers look for a new worker on full navigations; an installed app rarely makes one. */
const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Registers `/sw.js` and runs the update flow: a new version waits, the user is
 * offered "Refresh", and only that choice activates it and reloads the page, once
 * nothing holds the page (`holdReload`). Loaded after the page is interactive.
 */
export async function registerServiceWorker(labels: ServiceWorkerLabels): Promise<void> {
  const registration = await navigator.serviceWorker.register("/sw.js", {
    scope: "/",
    updateViaCache: "none",
  });
  let refreshing = false;
  let offered: ServiceWorker | null = null;

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // Only the tab where the user chose "Refresh" reloads; other tabs keep their work.
    if (refreshing) window.location.reload();
  });

  function apply(worker: ServiceWorker) {
    if (!canReloadNow()) {
      toast(labels.updateWaiting);
      whenReloadAllowed(() => apply(worker));
      return;
    }
    refreshing = true;
    worker.postMessage({ type: "SKIP_WAITING" });
  }

  function offer(worker: ServiceWorker) {
    // The first install has nothing to replace; an update is offered once.
    if (!navigator.serviceWorker.controller || offered === worker) return;
    offered = worker;
    toast(labels.updateReady, {
      id: "service-worker-update",
      duration: Number.POSITIVE_INFINITY,
      action: { label: labels.refresh, onClick: () => apply(worker) },
    });
  }

  if (registration.waiting) offer(registration.waiting);
  registration.addEventListener("updatefound", () => {
    const worker = registration.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") offer(worker);
    });
  });

  let lastCheck = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || Date.now() - lastCheck < UPDATE_CHECK_INTERVAL_MS)
      return;
    lastCheck = Date.now();
    registration.update().catch(() => undefined);
  });

  if (navigator.serviceWorker.controller) {
    const source = await postToWorker({ type: "DOCUMENT_SOURCE" });
    if (source?.fromCache) toast(labels.stale, { id: "service-worker-stale" });
  }
}
