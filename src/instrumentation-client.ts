import { reportError } from "./lib/errors/report";
import { afterInteractive } from "./lib/observability/after-interactive";

if (
  ["preview", "production"].includes(process.env.NEXT_PUBLIC_APP_ENV ?? "") &&
  process.env.NEXT_PUBLIC_SENTRY_DSN
) {
  const onError = (event: ErrorEvent) => reportError(event.error ?? new Error(event.message));
  const onRejection = (event: PromiseRejectionEvent) => reportError(event.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  afterInteractive(() => {
    void import("./lib/observability/sentry-client")
      .then(() => {
        window.removeEventListener("error", onError);
        window.removeEventListener("unhandledrejection", onRejection);
      })
      .catch(() => {
        console.warn("error_reporting_unavailable");
      });
  });
}
