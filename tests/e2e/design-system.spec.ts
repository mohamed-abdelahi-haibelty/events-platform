import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const REFERENCE_PAGE = { fr: "/fr/dev/ui", ar: "/ar/dev/ui" } as const;
const ARABIC_FONT_FILE = /thmanyah/i;
const WCAG_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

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

async function expectNoAccessibilityViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_AA_TAGS).analyze();
  expect(
    results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((n) => n.target) })),
  ).toEqual([]);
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
