import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

test("documents and API responses carry security headers", async ({ page, request }) => {
  const home = await page.goto("/fr");
  const health = await request.get("/api/health");
  for (const response of [home, health]) {
    expect(response?.headers()).toMatchObject({
      "strict-transport-security": "max-age=31536000",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-frame-options": "DENY",
      "permissions-policy": "camera=(), microphone=(), geolocation=()",
    });
    const headers = response?.headers() ?? {};
    const policy =
      headers["content-security-policy"] ?? headers["content-security-policy-report-only"];
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("script-src-attr 'none'");
    expect(policy).not.toContain("'unsafe-eval'");
  }
  await expect(page.locator("main")).toBeVisible();
});
