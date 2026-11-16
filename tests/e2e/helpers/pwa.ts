import { expect, type Page } from "@playwright/test";

/**
 * Chrome's own installability verdict for the loaded page (the check Lighthouse's
 * former "installable manifest" audit ran). Chromium only.
 */
export async function expectInstallable(page: Page) {
  const session = await page.context().newCDPSession(page);
  await expect
    .poll(async () => {
      const { installabilityErrors } = (await session.send("Page.getInstallabilityErrors")) as {
        installabilityErrors: { errorId: string }[];
      };
      return installabilityErrors.map((error) => error.errorId);
    })
    .toEqual([]);
  const manifest = (await session.send("Page.getAppManifest")) as {
    url: string;
    errors: { message: string }[];
  };
  expect(manifest.errors).toEqual([]);
  expect(new URL(manifest.url).pathname).toBe("/manifest.webmanifest");
  await session.detach();
}

/** Waits until the service worker controls the page (first visit: `clientsClaim`). */
export async function waitForWorker(page: Page) {
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 20_000,
    })
    .toBe(true);
}
