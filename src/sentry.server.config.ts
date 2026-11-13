import * as Sentry from "@sentry/nextjs";

import { buildInfo, serverEnv } from "./lib/env";
import { installErrorReporter } from "./lib/observability/capture";
import { sentryOptions } from "./lib/observability/sentry-options";

Sentry.init({
  ...sentryOptions,
  dsn: serverEnv.SENTRY_DSN,
  environment: serverEnv.APP_ENV,
  release: buildInfo.commitSha,
});
installErrorReporter();
