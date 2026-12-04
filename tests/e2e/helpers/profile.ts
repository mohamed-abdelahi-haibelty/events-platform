import { expect, type Page } from "@playwright/test";
import { chooseDate, chooseOption, SEEDED_CITY } from "./fields";

/** Complete the required profile step with synthetic data, then optionally choose interests. */
export async function completeOnboarding(page: Page, selectInterests = false) {
  await expect(page.locator('input[name="firstName"]')).toBeVisible();
  await page.locator('input[name="firstName"]').fill("Sara");
  await page.locator('input[name="lastName"]').fill("Exemple");
  await chooseDate(page, page.locator('[data-field="birthDate"]'), "2000-01-01");
  await expect(page.locator('input[name="birthDate"]')).toHaveValue("2000-01-01");
  await page.locator('input[name="phone"]').fill("22 12 34 56");
  await chooseOption(page, page.locator('[data-field="cityId"]'), SEEDED_CITY);
  await expect(page.locator('input[name="cityId"]')).not.toHaveValue("");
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
