import { defineConfig } from "@playwright/test";
import { z } from "zod";

import smoke from "./playwright.config";

const environment = z
  .object({
    BASE_URL: z.url({ protocol: /^https$/ }),
    DEPLOYMENT_ENV: z.enum(["preview", "production"]),
    EXPECTED_COMMIT: z.string().regex(/^[a-f0-9]{40}$/),
  })
  .safeParse(process.env);

if (!environment.success) {
  throw new Error("Deployment smoke requires BASE_URL, DEPLOYMENT_ENV and EXPECTED_COMMIT.");
}

export default defineConfig(smoke, {
  testDir: "./tests",
  testMatch: [
    "e2e/smoke.spec.ts",
    ...(environment.data.DEPLOYMENT_ENV === "preview" ? ["e2e/seo.spec.ts"] : []),
    "deployment/*.spec.ts",
  ],
  webServer: [],
  use: { baseURL: environment.data.BASE_URL },
});
