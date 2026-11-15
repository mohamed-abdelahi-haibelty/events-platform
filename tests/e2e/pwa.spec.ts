import { expect, test } from "@playwright/test";

import { expectInstallable } from "./helpers/pwa";

test.describe("installable app", () => {
  test("the home page meets Chrome's installability criteria", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Installability is reported by Chromium only");
    await page.goto("/fr");
    await expectInstallable(page);
  });

  test("iOS reads the touch icon, home-screen title and theme colour", async ({ page }) => {
    await page.goto("/ar");
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      "href",
      /apple-icon/,
    );
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
      "content",
      "فعاليات HEC",
    );
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#efeee9");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest",
    );
  });
});
