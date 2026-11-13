import { execSync } from "node:child_process";

import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Validates every environment variable at startup: `next dev` and `next build` stop
// with a readable message when one is missing or malformed.
import { publicEnv, serverEnv } from "./src/lib/env";

function resolveCommitSha(): string {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "unknown";
  }
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  typedRoutes: true,
  poweredByHeader: false,
  agentRules: false,
  headers: () =>
    serverEnv.APP_ENV === "preview"
      ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }]
      : [],
  env: {
    APP_COMMIT_SHA: resolveCommitSha(),
    NEXT_PUBLIC_APP_ENV: serverEnv.APP_ENV,
    NEXT_PUBLIC_APP_URL:
      serverEnv.APP_ENV === "preview" && process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : publicEnv.NEXT_PUBLIC_APP_URL,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin({
  requestConfig: "./src/lib/i18n/request.ts",
  experimental: {
    // Generates src/messages/fr.d.json.ts (ignored) so message arguments are typed.
    createMessagesDeclaration: "./src/messages/fr.json",
  },
});

export default withSentryConfig(withNextIntl(nextConfig), {
  ...(serverEnv.SENTRY_ORG ? { org: serverEnv.SENTRY_ORG } : {}),
  ...(serverEnv.SENTRY_PROJECT ? { project: serverEnv.SENTRY_PROJECT } : {}),
  ...(serverEnv.SENTRY_AUTH_TOKEN ? { authToken: serverEnv.SENTRY_AUTH_TOKEN } : {}),
  release: { name: resolveCommitSha() },
  sourcemaps: {
    disable: !serverEnv.SENTRY_AUTH_TOKEN,
    deleteSourcemapsAfterUpload: true,
  },
  widenClientFileUpload: true,
  telemetry: false,
  silent: !process.env.CI,
  bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true },
});
