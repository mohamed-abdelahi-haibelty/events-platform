import { expect, test } from "@playwright/test";

const LOCALE_PAGES = [
  { path: "/fr", lang: "fr", dir: "ltr" },
  { path: "/ar", lang: "ar", dir: "rtl" },
  { path: "/en", lang: "en", dir: "ltr" },
] as const;

for (const { path, lang, dir } of LOCALE_PAGES) {
  test(`${path} renders with lang="${lang}" and dir="${dir}"`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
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
