import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

// The about page is static content; the home page renders its events per request.
const LOCALE_PAGES = [
  { path: "/fr/a-propos", lang: "fr", dir: "ltr", signIn: "/fr/connexion" },
  { path: "/ar/about", lang: "ar", dir: "rtl", signIn: "/ar/sign-in" },
  { path: "/en/about", lang: "en", dir: "ltr", signIn: "/en/sign-in" },
] as const;

for (const { path, lang, dir, signIn } of LOCALE_PAGES) {
  test(`${path} renders with lang="${lang}" and dir="${dir}"`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    // Served from the build-time prerender: i18n forces no dynamic rendering. Since the
    // desktop top bar shows the signed-in account, its account button is streamed per
    // request inside Suspense (x-nextjs-postponed); its prerendered fallback, the
    // sign-in link, and the page content are in the HTML of an anonymous visit.
    expect(await response?.headerValues("x-nextjs-prerender")).toContain("1");
    const html = (await response?.text()) ?? "";
    expect(html).toContain(`href="${signIn}"`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.locator("html")).toHaveAttribute("dir", dir);
  });
}

test.describe("with an Arabic browser", () => {
  test.use({ locale: "ar-MR" });

  test("/ redirects to the Arabic home page", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/ar$/);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  });
});

test.describe("with a browser language the platform does not offer", () => {
  test.use({ locale: "de-DE" });

  test("/ falls back to French", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/fr$/);
  });
});

test("switching to Arabic keeps the page, turns it right-to-left and is remembered", async ({
  page,
}) => {
  await page.goto("/fr/dev/ui");
  await expect(page.getByRole("link", { name: "Français" })).toHaveAttribute(
    "aria-current",
    "true",
  );

  await page.getByRole("link", { name: "العربية" }).click();

  await expect(page).toHaveURL(/\/ar\/dev\/ui$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.getByRole("link", { name: "العربية" })).toHaveAttribute("aria-current", "true");

  // The browser asks for English, but the stored choice wins.
  await page.goto("/");
  await expect(page).toHaveURL(/\/ar$/);
});

test("the home page switches between all three languages", async ({ page }) => {
  await page.goto("/fr");
  await page.getByRole("banner").locator("summary").click();
  await page.getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.getByRole("banner").locator("summary").click();
  await page.getByRole("link", { name: "العربية" }).click();
  await expect(page).toHaveURL(/\/ar$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("موريتانيا");

  await page.getByRole("banner").locator("summary").click();
  await page.getByRole("link", { name: "Français" }).click();
  await expect(page).toHaveURL(/\/fr$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
});
