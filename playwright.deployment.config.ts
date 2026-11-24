import { createHash } from "node:crypto";

import { defineConfig } from "@playwright/test";
import { z } from "zod";

import { LAUNCH_ACCESS_COOKIE, LAUNCH_ACCESS_DIGEST_PREFIX } from "./src/lib/launch-gate";
import smoke from "./playwright.config";

const environment = z
  .object({
    BASE_URL: z.url({ protocol: /^https$/ }),
    DEPLOYMENT_ENV: z.enum(["preview", "production"]),
    EXPECTED_COMMIT: z.string().regex(/^[a-f0-9]{40}$/),
    // Set while the pre-launch gate is closed, so the smoke tests see the real site.
    LAUNCH_ACCESS_KEY: z.preprocess((value) => value || undefined, z.string().min(32).optional()),
  })
  .safeParse(process.env);

if (!environment.success) {
  throw new Error("Deployment smoke requires BASE_URL, DEPLOYMENT_ENV and EXPECTED_COMMIT.");
}

const launchKey = environment.data.LAUNCH_ACCESS_KEY;

export default defineConfig(smoke, {
  testDir: "./tests",
  testMatch: [
    "e2e/smoke.spec.ts",
    ...(environment.data.DEPLOYMENT_ENV === "preview" ? ["e2e/seo.spec.ts"] : []),
    "deployment/*.spec.ts",
  ],
  webServer: [],
  use: {
    baseURL: environment.data.BASE_URL,
    ...(launchKey && {
      storageState: {
        cookies: [
          {
            name: LAUNCH_ACCESS_COOKIE,
            value: createHash("sha256")
              .update(`${LAUNCH_ACCESS_DIGEST_PREFIX}${launchKey}`)
              .digest("hex"),
            domain: new URL(environment.data.BASE_URL).hostname,
            path: "/",
            expires: -1,
            httpOnly: true,
            secure: true,
            sameSite: "Lax" as const,
          },
        ],
        origins: [],
      },
    }),
  },
});
