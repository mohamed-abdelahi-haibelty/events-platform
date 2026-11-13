import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { expireResendCooldown, readSignInCode } from "./helpers/auth";

for (const locale of ["fr", "ar", "en"] as const) {
  test(`email-code sign-up and sign-in in ${locale}`, async ({ page }) => {
    const email = `auth-${randomUUID()}@example.test`;
    const route = locale === "fr" ? "connexion" : "sign-in";
    await page.goto(`/${locale}/${route}`);
    await page.locator('input[name="email"]').fill(email);
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('input[name="code"]')).toBeVisible();
    await page.locator('input[name="code"]').fill(await readSignInCode(email));
    await page.locator("form").last().locator('button[type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(locale === "fr" ? "/bienvenue" : "/welcome"));
    await page
      .getByRole("link", {
        name: locale === "fr" ? "Continuer" : locale === "ar" ? "متابعة" : "Continue",
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(new RegExp(locale === "fr" ? "/profil" : "/profile"));
    await page
      .getByRole("button", {
        name: locale === "fr" ? "Se déconnecter" : locale === "ar" ? "تسجيل الخروج" : "Sign out",
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(new RegExp(`/${route}`));
    await expireResendCooldown(email);
    await page.locator('input[name="email"]').fill(email);
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('input[name="code"]')).toBeVisible();
    await page.locator('input[name="code"]').fill(await readSignInCode(email));
    await page.locator("form").last().locator('button[type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(locale === "fr" ? "/profil" : "/profile"));
  });
}
