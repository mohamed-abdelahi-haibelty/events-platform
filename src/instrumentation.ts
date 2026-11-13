import type { Instrumentation } from "next";

function isEnabled() {
  return ["preview", "production"].includes(process.env.APP_ENV ?? "") && !!process.env.SENTRY_DSN;
}

export async function register() {
  if (!isEnabled()) return;
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("./sentry.edge.config");
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (!isEnabled()) return;
  const [Sentry, { routeContext }] = await Promise.all([
    import("@sentry/nextjs"),
    import("./lib/observability/route"),
  ]);
  const route = routeContext(request.path);
  Sentry.withScope((scope) => {
    scope.setTags({ ...route, boundary: "route" });
    Sentry.captureRequestError(
      error,
      { path: route.route, method: request.method, headers: {} },
      {
        ...context,
        routePath: route.route,
      },
    );
  });
};
