import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// Validates every environment variable at startup: `next dev` and `next build` stop
// with a readable message when one is missing or malformed.
import { requireAuthEnv } from "./src/lib/auth/deployment-env";
import { publicEnv, serverEnv } from "./src/lib/env";
import { IMAGE_WIDTHS } from "./src/lib/cloudinary/variants";
import { resolveCommitSha } from "./src/lib/observability/commit-sha";
import { requireMonitoringEnv } from "./src/lib/observability/deployment-env";
import { uploadSourceMaps } from "./src/lib/observability/source-maps";
import { documentCsp, securityHeaders } from "./src/lib/security-headers";
import { SCANNER_PERMISSIONS_POLICY } from "./src/lib/pwa/scanner-route";

if (process.env.VERCEL === "1" && ["preview", "production"].includes(serverEnv.APP_ENV)) {
  requireMonitoringEnv(process.env);
  requireAuthEnv(process.env);
}

function serviceWorkerCsp(): string {
  const sentry = publicEnv.NEXT_PUBLIC_SENTRY_DSN
    ? ` ${new URL(publicEnv.NEXT_PUBLIC_SENTRY_DSN).origin}`
    : "";
  return `default-src 'none'; connect-src 'self' https://res.cloudinary.com${sentry}`;
}

const nextConfig: NextConfig = {
  // The local monitoring suite builds a preview-configured app into its own folder, so it
  // never replaces the test build (and its build cache) that the browser suite uses.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  typedRoutes: true,
  poweredByHeader: false,
  agentRules: false,
  // Every image goes through Cloudinary's fixed variants; Vercel image optimization is
  // never used. Only the variant widths can be requested.
  images: {
    loader: "custom",
    loaderFile: "./src/lib/cloudinary/loader.ts",
    deviceSizes: [...IMAGE_WIDTHS.deviceSizes],
    imageSizes: [...IMAGE_WIDTHS.imageSizes],
    qualities: [75],
  },
  // Server Function arguments include sign-in codes and must never reach dev logs.
  logging: { serverFunctions: false },
  headers: () => [
    {
      source: "/:path*",
      headers: [
        ...securityHeaders,
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        {
          key:
            serverEnv.APP_ENV === "preview"
              ? "Content-Security-Policy-Report-Only"
              : "Content-Security-Policy",
          value: documentCsp({
            development: process.env.NODE_ENV === "development",
            sentryDsn: publicEnv.NEXT_PUBLIC_SENTRY_DSN,
            posthogHost: publicEnv.NEXT_PUBLIC_POSTHOG_HOST,
          }),
        },
      ],
    },
    {
      source: "/:locale(fr|ar|en)/scan/:eventId",
      headers: [{ key: "Permissions-Policy", value: SCANNER_PERMISSIONS_POLICY }],
    },
    {
      // Always revalidated, so a new deployment's worker is found on the next visit. The
      // worker's own policy limits what it may fetch: this site, Cloudinary images and
      // error reports to Sentry.
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache" },
        { key: "Content-Security-Policy", value: serviceWorkerCsp() },
      ],
    },
    ...(serverEnv.APP_ENV === "preview"
      ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }]
      : []),
  ],
  env: {
    APP_COMMIT_SHA: resolveCommitSha(),
    NEXT_PUBLIC_APP_ENV: serverEnv.APP_ENV,
    NEXT_PUBLIC_APP_URL:
      serverEnv.APP_ENV === "preview" && process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : publicEnv.NEXT_PUBLIC_APP_URL,
  },
  turbopack: {
    debugIds: true,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  productionBrowserSourceMaps: !!serverEnv.SENTRY_AUTH_TOKEN,
  compiler: {
    async runAfterProductionCompile({ distDir }) {
      if (!serverEnv.SENTRY_AUTH_TOKEN || !serverEnv.SENTRY_ORG || !serverEnv.SENTRY_PROJECT)
        return;
      await uploadSourceMaps({
        distDir,
        release: resolveCommitSha(),
        authToken: serverEnv.SENTRY_AUTH_TOKEN,
        org: serverEnv.SENTRY_ORG,
        project: serverEnv.SENTRY_PROJECT,
      });
    },
  },
};

const withNextIntl = createNextIntlPlugin({
  requestConfig: "./src/lib/i18n/request.ts",
  experimental: {
    // Generates src/messages/fr.d.json.ts (ignored) so message arguments are typed.
    createMessagesDeclaration: "./src/messages/fr.json",
    // ICU messages are compiled at build time, so the browser bundle ships a small
    // formatter instead of the ICU parser (intl-messageformat) on every page.
    messages: { path: "./src/messages", format: "json", locales: "infer", precompile: true },
  },
});

export default withSentryConfig(withNextIntl(nextConfig), {
  ...(serverEnv.SENTRY_ORG ? { org: serverEnv.SENTRY_ORG } : {}),
  ...(serverEnv.SENTRY_PROJECT ? { project: serverEnv.SENTRY_PROJECT } : {}),
  ...(serverEnv.SENTRY_AUTH_TOKEN ? { authToken: serverEnv.SENTRY_AUTH_TOKEN } : {}),
  release: { name: resolveCommitSha(), create: false, finalize: false },
  // The SDK's uploader re-injects IDs without shifting indexed Turbopack maps.
  // The compile hook above uploads native maps through the dedicated CLI instead.
  sourcemaps: { disable: true },
  useRunAfterProductionCompileHook: false,
  widenClientFileUpload: true,
  telemetry: false,
  silent: !process.env.CI,
  bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true },
});
