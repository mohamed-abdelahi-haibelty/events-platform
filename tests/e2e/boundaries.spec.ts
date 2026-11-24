import { expect, type Locator } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { SECRET_ERROR_DETAIL } from "../../src/app/[locale]/dev/error/secret-detail";
import { expectNoAccessibilityViolations } from "./helpers/axe";

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

const NOT_FOUND = [
  {
    path: "/fr/cette-page-nexiste-pas",
    title: "Cette page n’existe pas",
    link: "Voir le calendrier",
    calendar: "/fr/evenements",
  },
  {
    path: "/ar/no-such-page/at-all",
    title: "هذه الصفحة غير موجودة",
    link: "عرض التقويم",
    calendar: "/ar/events",
  },
  {
    path: "/en/missing",
    title: "This page doesn’t exist",
    link: "View the calendar",
    calendar: "/en/events",
  },
] as const;

for (const { path, title, link, calendar } of NOT_FOUND) {
  test(`${path} answers 404 with the translated not-found page and a link to the calendar`, async ({
    page,
  }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.getByRole("link", { name: link })).toHaveAttribute("href", calendar);
    // The logo still leads home.
    await expect(page.getByRole("banner").getByRole("link")).toHaveAttribute(
      "href",
      calendar.replace(/\/(evenements|events)$/, ""),
    );
    await expectNoAccessibilityViolations(page);
  });
}

for (const { locale, title, retry } of [
  { locale: "fr", title: "Quelque chose n'a pas fonctionné", retry: "Réessayer" },
  { locale: "ar", title: "حدث خلل ما", retry: "إعادة المحاولة" },
] as const) {
  test(`a failing page shows the translated error boundary and nothing technical (${locale})`, async ({
    page,
  }) => {
    const response = await page.goto(`/${locale}/dev/error`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.getByRole("button", { name: retry })).toBeVisible();

    // Neither the HTML nor the rendered page carries the thrown message or a stack.
    const html = (await response?.text()) ?? "";
    const rendered = await page.content();
    for (const text of [html, rendered]) {
      expect(text).not.toContain(SECRET_ERROR_DETAIL);
      expect(text).not.toContain("dev-secret");
      expect(text).not.toMatch(/at \w+ \(|\.tsx?:\d+:\d+/);
    }
  });
}

/** Position and size of an element relative to its pair's container. */
async function box(container: Locator, selector: string) {
  const [outer, inner] = await Promise.all([
    container.boundingBox(),
    container.locator(selector).first().boundingBox(),
  ]);
  if (!outer || !inner) throw new Error(`${selector} is not rendered`);
  return { top: inner.y - outer.y, height: inner.height };
}

/** Equal to within half a pixel: line boxes of some fonts round differently per engine. */
function expectSameLength(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThan(0.5);
}

const FIRST = ":scope > :nth-child(1)";
const SECOND = ":scope > :nth-child(2)";

for (const locale of ["fr", "ar"] as const) {
  test(`skeletons take exactly the place of their content (${locale})`, async ({ page }) => {
    await page.goto(`/${locale}/dev/skeletons`);
    await page.evaluate(() => document.fonts.ready);

    for (const name of ["sign-in-required", "text-page"]) {
      const pair = page.locator(`[data-pair="${name}"]`);
      const skeleton = pair.locator('[data-role="skeleton"]');
      const content = pair.locator('[data-role="content"]');

      // The heading line is as tall as the title, and the tile starts where it will.
      const [skeletonHeading, contentHeading] = [
        await box(skeleton, FIRST),
        await box(content, FIRST),
      ];
      expectSameLength(skeletonHeading.height, contentHeading.height);
      expectSameLength((await box(skeleton, SECOND)).top, (await box(content, SECOND)).top);
    }

    // The sign-in tile is as tall as its skeleton.
    const pair = page.locator('[data-pair="sign-in-required"]');
    expectSameLength(
      (await box(pair.locator('[data-role="skeleton"]'), SECOND)).height,
      (await box(pair.locator('[data-role="content"]'), SECOND)).height,
    );
  });
}
