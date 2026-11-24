import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { expectNoAccessibilityViolations } from "./helpers/axe";

const REFERENCE_PAGE = { fr: "/fr/dev/ui", ar: "/ar/dev/ui" } as const;
const ARABIC_FONT_FILE = /thmanyah/i;
const SKELETON_COLOURS = {
  card: ["rgb(230, 229, 223)", "rgb(247, 247, 244)"],
  ink: ["rgb(42, 42, 47)", "rgb(58, 58, 64)"],
  lime: ["rgb(211, 239, 143)", "rgb(238, 251, 208)"],
  peach: ["rgb(255, 213, 190)", "rgb(255, 231, 218)"],
  sky: ["rgb(199, 229, 255)", "rgb(223, 240, 255)"],
};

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
  await expect(page.getByRole("button", { name: "S’inscrire en un clic", exact: true })).toHaveCSS(
    "height",
    "54px",
  );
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
    for (const tone of ["card", "ink", "lime", "peach", "sky"] as const) {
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
      const background = await skeleton.evaluate(
        (element) => getComputedStyle(element).backgroundImage,
      );
      for (const colour of SKELETON_COLOURS[tone]) expect(background).toContain(colour);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(samples.first()).toHaveCSS("animation-name", "none");
  });
}

test("top progress waits 300 ms and cleans up when loading ends", async ({ page }) => {
  await openReferencePage(page, "fr");
  const now = new Date();
  await page.clock.install({ time: now });
  // Pause a second ahead: on a busy machine real time can pass `now` before this call.
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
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

test("a slow streamed route shows progress and skeletons before content", async ({ page }) => {
  await openReferencePage(page, "fr");
  // Add request latency, disable the browser's HTTP cache, and keep streaming intact.
  await page.route("**/dev/skeletons?slow=1*", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await route.continue();
  });
  await page.getByRole("link", { name: "Tester une route lente" }).click();
  await expect(page.locator('[aria-busy="true"] [data-slot="skeleton"]').first()).toBeVisible();
  await expect(page.locator('[data-slot="top-progress"]')).toBeVisible();
  await expect(page.locator('[data-loaded="true"]')).toBeVisible();
  await expect(page.locator('[data-slot="top-progress"]')).toHaveCount(0);
});

test("all downloadable card templates are served", async ({ request }) => {
  for (const direction of ["portrait", "paysage"]) {
    for (const format of ["png", "svg"]) {
      const response = await request.get(
        `/brand/card-template/gabarit-carte-${direction}.${format}`,
      );
      expect(response.ok()).toBe(true);
      expect(response.headers()["content-type"]).toContain(
        format === "png" ? "image/png" : "image/svg+xml",
      );
      expect((await response.body()).length).toBeGreaterThan(1000);
    }
  }
});
