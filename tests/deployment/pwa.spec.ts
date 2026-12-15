import { expect, test } from "@playwright/test";

import { expectInstallable } from "../e2e/helpers/pwa";

/** How long the installed worker may take to control the page on a fresh deployment. */
const WORKER_WAIT_MS = 30_000;

test("the deployed worker script is served fresh, with its own policy", async ({ request }) => {
  const response = await request.get("/sw.js");
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("javascript");
  expect(response.headers()["cache-control"]).toBe("no-cache");
  expect(response.headers()["content-security-policy"]).toContain("default-src 'none'");
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  expect(await manifest.json()).toMatchObject({
    display: "standalone",
    start_url: "/launch?source=pwa",
  });
  const launch = await request.get("/fr/launch?source=pwa", { maxRedirects: 0 });
  expect(launch.status()).toBe(307);
  expect(launch.headers().location).toMatch(/\/fr\/evenements$/);
  expect(launch.headers()["cache-control"]).toContain("no-store");
});

test.describe("installed app on the deployment", () => {
  test.use({ serviceWorkers: "allow" });
  test.skip(({ browserName }) => browserName !== "chromium", "Chromium reports installability");

  test("is installable, and its worker serves the offline page", async ({ page, context }) => {
    // Right after a deploy the worker installs and precaches on a cold deployment: the
    // wait below allows it 30 s, and the offline steps after it need their own time.
    test.setTimeout(WORKER_WAIT_MS + 45_000);
    await page.goto("/fr");
    await expectInstallable(page);
    await expect
      .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
        timeout: WORKER_WAIT_MS,
      })
      .toBe(true);
    await page.reload();
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("en Mauritanie");
    await page.goto("/fr/a-propos");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vous êtes hors connexion");
    // Still there once hydrated: its scripts are precached, so no chunk fails offline.
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vous êtes hors connexion");
  });
});
