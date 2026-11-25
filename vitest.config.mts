import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    coverage: {
      provider: "v8",
      include: ["src/features/*/lib/**", "src/lib/qr/**"],
      exclude: ["**/*.test.*", "**/*.d.ts"],
      reporter: ["text", "html", "json-summary"],
      thresholds: { lines: 90, branches: 90 },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.{ts,tsx}", "tests/helpers/**/*.test.ts", "scripts/**/*.test.ts"],
          setupFiles: ["./tests/setup-unit.ts"],
          // next-intl imports `next/server` without an extension, which only a bundler
          // resolves (Next.js has no exports map); let Vite process it.
          server: { deps: { inline: ["next-intl"] } },
          env: { APP_ENV: "test", NEXT_PUBLIC_APP_URL: "http://localhost:3000" },
          allowOnly: false,
          restoreMocks: true,
          unstubEnvs: true,
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          globalSetup: ["./tests/setup-integration.ts"],
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          fileParallelism: false,
          sequence: { concurrent: false },
          allowOnly: false,
          testTimeout: 10_000,
          hookTimeout: 10_000,
        },
      },
    ],
  },
});
