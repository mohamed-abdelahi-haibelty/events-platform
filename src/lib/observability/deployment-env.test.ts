import { describe, expect, it } from "vitest";

import { requireMonitoringEnv } from "./deployment-env";

describe("deployment monitoring configuration", () => {
  it("refuses a deployment without monitoring instead of silently disabling capture", () => {
    expect(() => requireMonitoringEnv({})).toThrow("SENTRY_DSN");
    expect(() => requireMonitoringEnv({ SENTRY_DSN: "private-value" })).toThrow(
      "NEXT_PUBLIC_POSTHOG_KEY",
    );
    expect(() => requireMonitoringEnv({ SENTRY_DSN: "private-value" })).not.toThrow(
      "private-value",
    );
  });
  it("accepts a complete capture and source-map configuration", () => {
    expect(() =>
      requireMonitoringEnv({
        SENTRY_DSN: "server-dsn",
        NEXT_PUBLIC_SENTRY_DSN: "public-dsn",
        SENTRY_AUTH_TOKEN: "private-token",
        SENTRY_ORG: "org",
        SENTRY_PROJECT: "project",
        NEXT_PUBLIC_POSTHOG_KEY: "project-key",
        NEXT_PUBLIC_POSTHOG_HOST: "https://eu.i.posthog.com",
      }),
    ).not.toThrow();
  });
});
