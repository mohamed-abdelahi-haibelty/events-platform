import * as Sentry from "@sentry/nextjs";

import { installErrorReporter } from "./capture";
import { sentryOptions } from "./sentry-options";

// Inlined at build time and validated by `next.config.ts`; `env.ts` and its zod
// dependency stay out of this deferred chunk (see browser-bundle.test.ts).
Sentry.init({
  ...sentryOptions,
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN || undefined,
  environment: process.env.NEXT_PUBLIC_APP_ENV,
  release: process.env.APP_COMMIT_SHA ?? "unknown",
  integrations: [
    Sentry.eventFiltersIntegration(),
    Sentry.globalHandlersIntegration(),
    Sentry.browserApiErrorsIntegration(),
    Sentry.dedupeIntegration(),
  ],
  ignoreErrors: [
    /^Script error\.?$/,
    /^(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.)$/,
  ],
  denyUrls: [/^(chrome|moz|safari)-extension:\/\//],
});
installErrorReporter();
