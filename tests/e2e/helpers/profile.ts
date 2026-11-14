import { expect, type Page } from "@playwright/test";

/** Complete the required profile step with synthetic data, then optionally choose interests. */
export async function completeOnboarding(page: Page, selectInterests = false) {
  await expect(page.locator('input[name="firstName"]')).toBeVisible();
  await page.locator('input[name="firstName"]').fill("Sara");
  await page.locator('input[name="lastName"]').fill("Exemple");
  await page.locator('input[name="birthDate"]').fill("2000-01-01");
  await page.locator('input[name="phone"]').fill("22 12 34 56");
  const city = page.locator('select[name="cityId"]');
  const value = await city.locator('option:not([value=""])').first().getAttribute("value");
  if (!value) throw new Error("Missing seeded cities");
  await city.selectOption(value);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('input[name="domainIds"]').first()).toBeAttached();
  if (selectInterests) {
    await page
      .locator("label")
      .filter({ has: page.locator('input[name="domainIds"]') })
      .first()
      .click();
    await page.locator('form button[type="submit"]').click();
  } else {
    await page.locator("main form a").click();
  }
}
