import { expect, type Page, test } from "@playwright/test";

import { expectNoAccessibilityViolations } from "./helpers/axe";

const REFERENCE_PAGE = { fr: "/fr/dev/ui", ar: "/ar/dev/ui" } as const;
const ARABIC_FONT_FILE = /thmanyah/i;

/** Records every font file the page requests. */
function trackFontRequests(page: Page) {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font" || request.url().endsWith(".woff2")) {
      urls.push(request.url());
    }
  });
  return urls;
}

/** Base UI links form controls to their labels when it hydrates; wait for it. */
async function openReferencePage(page: Page, locale: keyof typeof REFERENCE_PAGE) {
  await page.goto(REFERENCE_PAGE[locale]);
  await expect(page.getByRole("switch", { name: "Rappels par e-mail" })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // Entrance animations would otherwise be caught mid-fade by the contrast check.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("the reference page has no accessibility violations in French (LTR)", async ({ page }) => {
  await openReferencePage(page, "fr");
  await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expectNoAccessibilityViolations(page);
});

test("the reference page has no accessibility violations in Arabic (RTL)", async ({ page }) => {
  await openReferencePage(page, "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expectNoAccessibilityViolations(page);
});

test("French pages never request the Arabic font; the Arabic view does", async ({ page }) => {
  const fonts = trackFontRequests(page);

  await page.goto("/fr");
  await openReferencePage(page, "fr");
  await page.evaluate(() => document.fonts.ready);
  expect(fonts.length).toBeGreaterThan(0);
  expect(fonts.filter((url) => ARABIC_FONT_FILE.test(url))).toEqual([]);

  const arabicFont = page.waitForRequest((request) => ARABIC_FONT_FILE.test(request.url()));
  await openReferencePage(page, "ar");
  await arabicFont;
});

for (const locale of ["fr", "ar"] as const) {
  test(`loading tones shimmer in reading direction and become static (${locale})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await openReferencePage(page, locale);
    const samples = page.locator('section[aria-label="Chargement"] [data-slot="skeleton"]');
    for (const tone of ["card", "ink", "lime", "peach", "sky"]) {
      const skeleton = page
        .locator(`section[aria-label="Chargement"] [data-slot="skeleton"][data-tone="${tone}"]`)
        .first();
      await expect(skeleton).toHaveAttribute("aria-hidden", "true");
      await expect(skeleton).toHaveCSS("animation-duration", "1.4s");
      await expect(skeleton).toHaveCSS(
        "animation-direction",
        locale === "ar" ? "reverse" : "normal",
      );
      await expect(skeleton).toHaveCSS("background-size", "200% 100%");
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(samples.first()).toHaveCSS("animation-name", "none");
  });
}

test("top progress waits 300 ms and cleans up when loading ends", async ({ page }) => {
  await openReferencePage(page, "fr");
  const now = new Date();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now);
  await page
    .getByRole("button", { name: "Afficher la progression" })
    .evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.getByRole("button", { name: "Masquer la progression" })).toBeVisible();
  const bar = page.locator('[data-slot="top-progress"]');
  await page.clock.runFor(299);
  await expect(bar).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(bar).toBeVisible();
  await expect(bar).toHaveCSS("height", "3px");
  await page.getByRole("button", { name: "Masquer la progression" }).click();
  await expect(bar).toHaveCount(0);
  await page.getByRole("button", { name: "Afficher la progression" }).click();
  await page.getByRole("button", { name: "Masquer la progression" }).click();
  await page.clock.runFor(500);
  await expect(bar).toHaveCount(0);
});
