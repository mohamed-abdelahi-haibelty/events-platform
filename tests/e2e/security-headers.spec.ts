import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import { authenticate } from "./helpers/auth";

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

test("private documents receive fresh script nonces while public pages stay cacheable", async ({
  page,
}) => {
  await authenticate(page, "user", "fr");
  const first = await page.goto("/fr/profil");
  await expect(page.locator("main")).toBeVisible();
  const nonceOf = (value?: string) => value?.match(/'nonce-([^']+)'/)?.[1];
  const scriptPolicy = (value?: string) =>
    value?.split("; ").find((directive) => directive.startsWith("script-src "));
  const firstPolicy = first?.headers()["content-security-policy"];
  const nonce = nonceOf(firstPolicy);
  expect(nonce).toBeTruthy();
  expect(scriptPolicy(firstPolicy)).not.toContain("'unsafe-inline'");
  expect(first?.headers()["cache-control"]).toContain("no-store");
  const nonceAttributes = await page
    .locator("script[nonce]")
    .evaluateAll((nodes) => nodes.map((node) => (node as HTMLScriptElement).nonce));
  expect(nonceAttributes).toContain(nonce);
  const second = await page.reload();
  expect(nonceOf(second?.headers()["content-security-policy"])).not.toBe(nonce);
  const publicPage = await page.goto("/fr");
  expect(nonceOf(publicPage?.headers()["content-security-policy"])).toBeUndefined();
});
