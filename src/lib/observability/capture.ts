import * as Sentry from "@sentry/nextjs";

import { setErrorReporter } from "../errors/report";
import { routeContext } from "./route";

/** withScope isolates user context between concurrent server requests. */
export function installErrorReporter(afterCapture?: () => void): void {
  setErrorReporter((error, context) => {
    Sentry.withScope((scope) => {
      const route = routeContext(
        context.route ?? (typeof window !== "undefined" ? window.location.pathname : ""),
      );
      scope.setTags({
        route: route.route,
        locale: context.locale ?? route.locale ?? "unknown",
        role: context.role ?? (context.userId ? "user" : "anonymous"),
        ...(context.action ? { action: context.action } : {}),
        ...(context.boundary ? { boundary: context.boundary } : {}),
      });
      scope.setUser(context.userId ? { id: context.userId } : null);
      Sentry.captureException(error);
      afterCapture?.();
    });
  });
}
