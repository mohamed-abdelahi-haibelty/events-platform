import * as Sentry from "@sentry/nextjs";

import { buildInfo, publicEnv } from "../env";
import { installErrorReporter } from "./capture";
import { sentryOptions } from "./sentry-options";

Sentry.init({
  ...sentryOptions,
  dsn: publicEnv.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_APP_ENV,
  release: buildInfo.commitSha,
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
