import * as Sentry from "@sentry/nextjs";

import { setErrorReporter } from "../errors/report";
import { routeContext } from "./route";

/** withScope isolates tags between concurrent server requests. */
export function installErrorReporter(afterCapture?: () => void): void {
  setErrorReporter((error, context) => {
    Sentry.withScope((scope) => {
      const route = routeContext(
        context.route ?? (typeof window !== "undefined" ? window.location.pathname : ""),
      );
      scope.setTags({
        route: route.route,
        locale: context.locale ?? route.locale ?? "unknown",
        role: context.role ?? "anonymous",
        ...(context.action ? { action: context.action } : {}),
        ...(context.boundary ? { boundary: context.boundary } : {}),
      });
      Sentry.captureException(error);
      afterCapture?.();
    });
  });
}
