import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import { authenticate, readSignInCode } from "./helpers/auth";
import { chooseOption } from "./helpers/fields";
import { completeOnboarding } from "./helpers/profile";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";

const messages = { fr, ar };

// Local account fixtures represent clients separate from the sign-in/code-entry suite.
// Vercel previews use the provider-owned address and keep the combined request budget.
if (!process.env.BASE_URL) {
  test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.40" } });
}

for (const locale of ["fr", "ar"] as const) {
  test(`profile onboarding, private interests and editing in ${locale}`, async ({ page }) => {
    test.setTimeout(90_000);
    await authenticate(page, "user", locale);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const welcome = locale === "fr" ? "bienvenue" : "welcome";
    await page.goto(
      `/${locale}/${welcome}?next=${encodeURIComponent(`/${locale}/${locale === "fr" ? "profil" : "profile"}`)}`,
    );
    const response = await page.request.get(page.url());
    expect(response.headers()["cache-control"]).toContain("private");
    await expectNoAccessibilityViolations(page);
    await expect(page.locator('input[name="phone"]')).toHaveAttribute("dir", "ltr");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await mkdir("/tmp/hec-profile-screens", { recursive: true });
    await page.screenshot({
      path: `/tmp/hec-profile-screens/${locale}-onboarding.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    // Desktop: the site's top bar and the fields two by two.
    await expect(
      page.getByRole("navigation", { name: messages[locale].navigation.mainLabel }),
    ).toBeVisible();
    const rowOf = async (selector: string) =>
      Math.round((await page.locator(selector).boundingBox())?.y ?? -1);
    expect(await rowOf('input[name="firstName"]')).toBe(await rowOf('input[name="lastName"]'));
    expect(await rowOf('[data-field="birthDate"]')).toBe(await rowOf('input[name="phone"]'));
    await expectNoAccessibilityViolations(page);
    await page.screenshot({
      path: `/tmp/hec-profile-screens/${locale}-1280-onboarding.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 360, height: 800 });
    const start = Date.now();
    await completeOnboarding(page, true);
    await expect(page).toHaveURL(new RegExp(locale === "fr" ? "/profil$" : "/profile$"));
    expect(Date.now() - start).toBeLessThan(60_000);
    await expect(page.locator('input[name="firstName"]')).toHaveValue("Sara");
    await expect(page.locator('input[name="cityId"]')).not.toHaveValue("");
    await expect(page.locator('input[name="phone"]')).toHaveValue("+22222123456");
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(
        `/${locale}/${welcome}?step=interests&next=${encodeURIComponent(`/${locale}/${locale === "fr" ? "profil" : "profile"}`)}`,
      );
      await expect(page.locator('input[name="domainIds"]').first()).toBeChecked();
      await expectNoAccessibilityViolations(page);
      await page.screenshot({
        path: `/tmp/hec-profile-screens/${locale}-${width}-onboarding-interests.png`,
        fullPage: true,
      });
    }
    await page.locator("main form a").click();
    await page.setViewportSize({ width: 360, height: 800 });

    await page.locator('input[name="firstName"]').fill(locale === "ar" ? "آمنة" : "Amina");
    await page
      .locator("form")
      .filter({ has: page.locator('input[name="firstName"]') })
      .locator('button[type="submit"]')
      .click();
    await expect(page.getByRole("status").filter({ hasText: /enregistrées|حفظ/ })).toBeVisible();
    await page.reload();
    await expect(page.locator('input[name="firstName"]')).toHaveValue(
      locale === "ar" ? "آمنة" : "Amina",
    );
    await expectNoAccessibilityViolations(page);
    await page.screenshot({
      path: `/tmp/hec-profile-screens/${locale}-profile.png`,
      fullPage: true,
    });
    const profilePath = `/${locale}/${locale === "fr" ? "profil" : "profile"}`;
    await page.goto(`${profilePath}/${locale === "fr" ? "interets" : "interests"}`);
    const chips = page.locator('input[name="domainIds"]');
    await expect(chips.first()).toBeChecked();
    await page
      .locator("label")
      .filter({ has: page.locator('input[name="domainIds"]') })
      .first()
      .click();
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole("status").filter({ hasText: /enregistrées|حفظ/ })).toBeVisible();
    await page.reload();
    await expect(chips.first()).not.toBeChecked();
    await expectNoAccessibilityViolations(page);
    await page.screenshot({
      path: `/tmp/hec-profile-screens/${locale}-interests.png`,
      fullPage: true,
    });
    await page.goto(`${profilePath}/preferences`);
    const reminders = page.locator('input[name="remindersEnabled"]');
    await expect(reminders).toBeChecked();
    await reminders.uncheck();
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole("status").filter({ hasText: /enregistrées|حفظ/ })).toBeVisible();
    await page.reload();
    await expect(reminders).not.toBeChecked();
    await expectNoAccessibilityViolations(page);
    await page.screenshot({
      path: `/tmp/hec-profile-screens/${locale}-preferences.png`,
      fullPage: true,
    });
    await chooseOption(page, page.locator('[data-field="locale"]'), "English");
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/en\/profile\/preferences$/);
    await expect(page.locator('input[name="locale"]')).toHaveValue("en");
    expect(
      (await page.context().cookies()).find((cookie) => cookie.name === "NEXT_LOCALE")?.value,
    ).toBe("en");
    await page.goto(profilePath);
    const newEmail = `changed-${randomUUID()}@example.test`;
    await page.locator('input[name="newEmail"]').fill(newEmail);
    await page.locator('section form button[type="submit"]').click();
    const code = page.locator('input[name="code"]');
    await expect(code).toBeFocused();
    await expectNoAccessibilityViolations(page);
    await page.screenshot({
      path: `/tmp/hec-profile-screens/${locale}-email-code.png`,
      fullPage: true,
    });
    const correct = await readSignInCode(newEmail);
    await code.fill(correct === "000000" ? "111111" : "000000");
    await page.locator('section form button[type="submit"]').click();
    await expect(page.locator('section form [role="alert"]')).not.toBeEmpty();
    await expect(page.locator('input[name="email"]')).not.toHaveValue(newEmail);
    await code.fill(correct);
    await page.locator('section form button[type="submit"]').click();
    await expect(page.locator('input[name="email"]')).toHaveValue(newEmail);
    await page.reload();
    await expect(page.locator('input[name="email"]')).toHaveValue(newEmail);
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const suffix of ["", locale === "fr" ? "/interets" : "/interests", "/preferences"]) {
        await page.goto(`${profilePath}${suffix}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        // The settings tabs show on every screen and mark one current section.
        const tabs = page.getByRole("navigation", {
          name: messages[locale].profile.accountNavigation,
        });
        await expect(tabs.locator('a[aria-current="page"]')).toHaveCount(1);
        await expectNoAccessibilityViolations(page);
        await page.screenshot({
          path: `/tmp/hec-profile-screens/${locale}-${width}-${suffix.replace("/", "") || "profile"}.png`,
          fullPage: true,
        });
      }
    }
  });
}
