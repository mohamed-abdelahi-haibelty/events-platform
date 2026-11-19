import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (!process.env.BASE_URL) {
  process.env.E2E_TEST_MODE = "1";
  process.env.E2E_AUTH_SECRET ??= randomBytes(48).toString("base64url");
}

// `localhost`, not 127.0.0.1: Next.js builds the URL of a localised-pathname rewrite
// (`/fr/inscriptions` → `/fr/registrations`) with `localhost`, so a server bound to
// 127.0.0.1 would redirect in a loop.
const baseURL = process.env.BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  // Two workers share one local server: with more, the 8 GB laptop swaps and WebKit
  // journeys fail on timing. Override with E2E_WORKERS (never above 2 on that laptop).
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : 2,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // The production build registers the service worker; journeys that test it opt in
    // (tests/e2e/pwa.spec.ts), so no other journey is served from a worker cache.
    serviceWorkers: "block",
  },
  projects: [
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
    { name: "mobile-webkit", use: { ...devices["iPhone 14"] } },
  ],
  ...(process.env.BASE_URL
    ? {}
    : {
        webServer: {
          command: "pnpm exec tsx scripts/start-e2e.ts",
          url: baseURL,
          reuseExistingServer: false,
          timeout: 60_000,
        },
      }),
});
