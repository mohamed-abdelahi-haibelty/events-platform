import { mkdir } from "node:fs/promises";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { authenticate, expireResendCooldown, readSignInCode } from "./helpers/auth";

for (const locale of ["fr", "ar"] as const) {
  test(`desktop sign-in and its brand panel are accessible in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/${locale === "fr" ? "connexion" : "sign-in"}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
}

for (const locale of ["fr", "ar", "en"] as const) {
  test(`email-code sign-up and sign-in in ${locale}`, async ({ page }) => {
    const email = `auth-${randomUUID()}@example.test`;
    const route = locale === "fr" ? "connexion" : "sign-in";
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/${route}`);
    await expectNoAccessibilityViolations(page);
    await mkdir("/tmp/hec-auth-screens", { recursive: true });
    await page.screenshot({ path: `/tmp/hec-auth-screens/${locale}-email.png` });
    await page.locator('input[name="email"]').fill(email);
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('input[name="code"]')).toBeVisible();
    await expectNoAccessibilityViolations(page);
    await page.screenshot({ path: `/tmp/hec-auth-screens/${locale}-code.png` });
    await page.locator('input[name="code"]').fill(await readSignInCode(email));
    await page.locator("form").last().locator('button[type="submit"]').click();
    await expect(page).toHaveURL(new RegExp(locale === "fr" ? "/bienvenue" : "/welcome"));
    await expectNoAccessibilityViolations(page);
    await page.screenshot({ path: `/tmp/hec-auth-screens/${locale}-welcome.png` });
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

test("a forged cookie cannot open a protected area or bypass raw auth protections", async ({
  page,
}) => {
  await page.context().addCookies([
    {
      name: process.env.BASE_URL ? "__Host-hec.session_token" : "hec.session_token",
      value: "forged",
      url: process.env.BASE_URL ?? "http://localhost:3000",
      secure: Boolean(process.env.BASE_URL),
    },
  ]);
  await page.goto("/fr/inscriptions");
  await expect(page).toHaveURL(/\/fr\/connexion\?next=/);
  const blocked = await page.request.post("/api/auth/email-otp/send-verification-otp", {
    data: { email: "bypass@example.test", type: "sign-in" },
  });
  expect(blocked.status()).toBe(404);
});

test("a participant cannot see the administrator area", async ({ page }) => {
  await authenticate(page);
  await page.goto("/fr/admin");
  await expect(page.getByRole("main")).toContainText("accès");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expectNoAccessibilityViolations(page);
});

test("sign out everywhere invalidates a second cached browser session", async ({
  page,
  browser,
}) => {
  await authenticate(page);
  await page.goto("/en/profile");
  const other = await browser.newContext({
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
  });
  try {
    await other.addCookies(await page.context().cookies());
    const second = await other.newPage();
    await second.goto("/en/profile");
    await expect(second.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Sign out everywhere", exact: true }).click();
    await expect(page).toHaveURL(/\/en\/sign-in/);
    await second.reload();
    await expect(second).toHaveURL(/\/en\/sign-in/);
  } finally {
    await other.close();
  }
});

test("sign-in returns a new account to its intended protected page", async ({ page }) => {
  const email = `return-${randomUUID()}@example.test`;
  await page.goto("/en/registrations?source=direct");
  await expect(page).toHaveURL(/\/en\/sign-in\?next=/);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.locator('input[name="code"]').fill(await readSignInCode(email));
  await page.locator("form").last().locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/en\/welcome/);
  await page.getByRole("link", { name: "Continue", exact: true }).click();
  await expect(page).toHaveURL(/\/en\/registrations\?source=direct$/);
});
