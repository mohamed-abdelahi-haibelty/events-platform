import { EnvError } from "../env";

const REQUIRED_MONITORING_KEYS = [
  "SENTRY_DSN",
  "NEXT_PUBLIC_SENTRY_DSN",
  "SENTRY_AUTH_TOKEN",
  "SENTRY_ORG",
  "SENTRY_PROJECT",
  "NEXT_PUBLIC_POSTHOG_KEY",
  "NEXT_PUBLIC_POSTHOG_HOST",
] as const;

/** Formats are validated by env.ts first; deployments must also have every service wired. */
export function requireMonitoringEnv(source: Record<string, string | undefined>): void {
  const missing = REQUIRED_MONITORING_KEYS.filter((key) => !source[key]?.trim());
  if (missing.length)
    throw new EnvError(`Missing deployed monitoring variables: ${missing.join(", ")}`);
}
