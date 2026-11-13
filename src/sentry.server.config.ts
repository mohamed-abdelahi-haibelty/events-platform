import * as Sentry from "@sentry/nextjs";
import { waitUntil } from "@vercel/functions";

import { buildInfo, serverEnv } from "./lib/env";
import { installErrorReporter } from "./lib/observability/capture";
import { sentryOptions } from "./lib/observability/sentry-options";

Sentry.init({
  ...sentryOptions,
  dsn: serverEnv.SENTRY_DSN,
  environment: serverEnv.APP_ENV,
  release: buildInfo.commitSha,
});
installErrorReporter(() => waitUntil(Sentry.flush(2000)));
