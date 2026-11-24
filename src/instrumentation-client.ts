import { config as configureZod } from "zod/v4/core";

import { hasQueuedErrors, onErrorQueued, reportError } from "./lib/errors/report";
import { afterInteractive } from "./lib/observability/after-interactive";

// Avoid Zod’s JIT capability probe under the browser’s Content Security Policy.
configureZod({ jitless: true });

if (
  ["preview", "production"].includes(process.env.NEXT_PUBLIC_APP_ENV ?? "") &&
  process.env.NEXT_PUBLIC_SENTRY_DSN
) {
  const onError = (event: ErrorEvent) => reportError(event.error ?? new Error(event.message));
  const onRejection = (event: PromiseRejectionEvent) => reportError(event.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  // The SDK is fetched only once an error is waiting and the page is interactive, so
  // error-free page views never download or evaluate it on a slow phone.
  let interactive = false;
  let requested = false;
  const load = () => {
    if (requested) return;
    requested = true;
    void import("./lib/observability/sentry-client")
      .then(() => {
        window.removeEventListener("error", onError);
        window.removeEventListener("unhandledrejection", onRejection);
      })
      .catch(() => {
        console.warn("error_reporting_unavailable");
      });
  };
  onErrorQueued(() => {
    if (interactive) load();
  });
  afterInteractive(() => {
    interactive = true;
    if (hasQueuedErrors()) load();
  });
}
