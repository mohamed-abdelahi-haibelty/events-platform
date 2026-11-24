import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { expectNoAccessibilityViolations } from "./helpers/axe";

test("a forged turn-off link changes nothing and lands on the not-valid page", async ({ page }) => {
  const response = await page.request.get("/api/reminders/off?token=forged.link", {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  expect(response.headers()["location"]).toMatch(/\/fr\/rappels\/desactivation\/invalid$/);

  await page.goto("/api/reminders/off?token=forged.link");
  await expect(page).toHaveURL(/\/fr\/rappels\/desactivation\/invalid$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.remindersOff.invalid.title);
  await expect(page.getByRole("link", { name: fr.remindersOff.account })).toHaveAttribute(
    "href",
    "/fr/profil/preferences",
  );
});

test("the confirmation page reads right to left in Arabic at 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/ar/reminders/off/done");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ar.remindersOff.done.title);
  await expect(page.getByText(ar.remindersOff.done.body)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expectNoAccessibilityViolations(page);
});
