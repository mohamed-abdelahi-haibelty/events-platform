import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

import { getTestDatabaseUrl } from "./tests/helpers/db";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  testDir: "./tests/observability",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  workers: 2,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Telemetry endpoints are intercepted with page.route, which a page controlled by
    // the service worker can bypass (WebKit); the worker has its own suite.
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"], viewport: { width: 360, height: 740 } },
    },
    {
      name: "mobile-webkit",
      use: { ...devices["iPhone 14"], viewport: { width: 360, height: 740 } },
    },
  ],
  // Reserved synthetic endpoints are intercepted in the browser; no service credentials
  // or production events are needed to exercise the enabled SDKs in CI.
  webServer: {
    command: "pnpm build && pnpm start --hostname localhost --port 3100",
    url: "http://localhost:3100",
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      APP_ENV: "preview",
      // Its own build folder: the test build in .next (and its build cache) stays intact.
      NEXT_DIST_DIR: ".next-preview",
      // The home page reads its events (cached) at request time: point it at the
      // disposable test database, which the browser suite migrates and seeds first.
      DATABASE_URL: getTestDatabaseUrl(),
      SENTRY_AUTH_TOKEN: "",
      SENTRY_DSN: "",
      NEXT_PUBLIC_APP_URL: "http://localhost:3100",
      NEXT_PUBLIC_SENTRY_DSN: "https://public@errors.example.com/1",
      NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
      NEXT_PUBLIC_POSTHOG_HOST: "https://telemetry.example.com",
    },
  },
});
