import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// These modules load after the page is interactive on every public page. The full
// `zod` build and the validated environment module (which imports it) cost ~30 kB gzip
// and a long main-thread task on mobile, so they stay out of this graph. Public values
// are inlined by the bundler and validated when `next.config.ts` loads `env.ts`.
const deferredBrowserModules = [
  "src/lib/analytics/events.ts",
  "src/lib/analytics/track.ts",
  "src/lib/analytics/posthog.ts",
  "src/lib/analytics/consent.ts",
  "src/lib/observability/route.ts",
  "src/lib/observability/sentry-client.ts",
  "src/lib/observability/sentry-options.ts",
  "src/lib/observability/capture.ts",
  "src/components/observability/analytics-runtime.tsx",
];

describe("deferred browser telemetry bundle", () => {
  it.each(deferredBrowserModules)("%s imports neither classic zod nor env", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).not.toMatch(/from ["']zod["']/);
    expect(source).not.toMatch(/from ["'](\.\.?\/)+env["']|from ["']@\/lib\/env["']/);
  });
});
