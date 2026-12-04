import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import fr from "../../src/messages/fr.json";
import ar from "../../src/messages/ar.json";
import en from "../../src/messages/en.json";
import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";

const developerUrl = process.env.NEXT_PUBLIC_DEVELOPER_URL ?? "";
const pages = {
  fr: ["/fr", "/fr/a-propos", "/fr/contact", "/fr/confidentialite", "/fr/conditions"],
  ar: ["/ar", "/ar/about", "/ar/contact", "/ar/privacy", "/ar/terms"],
  en: ["/en"],
};

for (const locale of ["fr", "ar", "en"] as const) {
  for (const width of [360, 1280]) {
    test(`${locale} public credit and menu at ${width}px`, async ({ page }) => {
      const messages = { fr, ar, en }[locale];
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const path of pages[locale]) {
        expect((await page.goto(path))?.status()).toBe(200);
        await expect(page.locator("footer")).toHaveCount(0);
        const credit = page.getByRole("link", {
          name: messages.developerCredit.label.replace("{name}", messages.developerCredit.name),
        });
        if (developerUrl) {
          await expect(credit).toBeVisible();
          await expect(credit).toHaveAttribute("href", developerUrl);
          await expect(credit).toHaveAttribute("target", "_blank");
          await expect(credit).toHaveAttribute("rel", "noopener");
          await expect(credit).toHaveCSS("font-size", "13px");
          await expect(credit.locator("b")).toHaveAttribute("dir", "ltr");
          await expect(credit.locator("b")).toHaveCSS("text-decoration-thickness", "3px");
          await expect(credit.locator("svg")).toHaveCSS("width", "14px");
          await expect(credit.locator("svg")).toHaveCSS("scale", locale === "ar" ? "-1 1" : "none");
        } else {
          await expect(credit).toHaveCount(0);
        }
        // The space kept for the footer before it renders is the space it takes after:
        // a change shifts the page, and a tap during the shift misses its target.
        const footer = page.locator("[class*='content-visibility']").last();
        const height = () => footer.evaluate((node) => node.getBoundingClientRect().height);
        const reserved = await height();
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await expect(
          page.getByRole("link", {
            name: messages.copyright.label.replace("{name}", messages.copyright.name),
          }),
        ).toBeVisible();
        expect(await height()).toBe(reserved);
        if (width === 360 && developerUrl) {
          const line = await page
            .getByRole("link", { name: /M\. Abdellahi Haibelty/ })
            .boundingBox();
          const bar = await page.locator("nav.fixed").boundingBox();
          expect(line).not.toBeNull();
          expect(bar).not.toBeNull();
          if (line && bar) expect(line.y + line.height).toBeLessThanOrEqual(bar.y);
        }
        if (process.env.CREDIT_SCREENSHOTS) {
          await page.screenshot({
            path: `${process.env.CREDIT_SCREENSHOTS}/${locale}-${width}-${path.split("/").pop() || "home"}.png`,
            fullPage: false,
          });
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        // The whole page is audited with the menu closed. The open menu covers part of the
        // page, and how much of a link under it peeks out depends on other journeys' data
        // (chip labels), so with the menu open the audit covers the header and its menu.
        await expectNoAccessibilityViolations(page);
        await page
          .getByRole("button", { name: messages.navigation.menuLabel, exact: true })
          .click();
        const menu = page.getByRole("navigation", { name: messages.navigation.informationLabel });
        for (const key of ["about", "sponsors", "contact", "privacy", "terms"] as const) {
          await expect(
            menu.getByRole("link", { name: messages.navigation[key], exact: true }),
          ).toBeVisible();
        }
        await expect(
          page.getByRole("navigation", { name: messages.languageSwitcher.label }),
        ).toBeVisible();
        await expectNoAccessibilityViolations(page, { include: "header" });
      }
    });
  }
}

for (const path of ["/fr/connexion", "/ar/sign-in", "/en/sign-in"]) {
  test(`credit is absent from sign-in (${path})`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("link", { name: /M\. Abdellahi Haibelty/ })).toHaveCount(0);
  });
}

for (const locale of ["fr", "ar"] as const) {
  for (const width of [360, 1280]) {
    test(`${locale} account credit and profile language switching at ${width}px`, async ({
      page,
    }) => {
      await authenticate(page);
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const path of locale === "fr"
        ? ["/fr/inscriptions", "/fr/profil"]
        : ["/ar/registrations", "/ar/profile"]) {
        expect((await page.goto(path))?.status()).toBe(200);
        await expect(page.getByRole("link", { name: /M\. Abdellahi Haibelty/ })).toHaveCount(
          developerUrl ? 1 : 0,
        );
        await expect(page.locator("footer")).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        if (/profil/.test(path)) {
          const languages = page
            .getByRole("main")
            .getByRole("navigation", { name: { fr, ar }[locale].languageSwitcher.label });
          await expect(languages.getByRole("link")).toHaveCount(3);
        }
        await expectNoAccessibilityViolations(page);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        if (width === 360 && developerUrl) {
          const line = await page
            .getByRole("link", { name: /M\. Abdellahi Haibelty/ })
            .boundingBox();
          const bar = await page.locator("nav.fixed").boundingBox();
          expect(line).not.toBeNull();
          expect(bar).not.toBeNull();
          if (line && bar) expect(line.y + line.height).toBeLessThanOrEqual(bar.y);
        }
        if (process.env.CREDIT_SCREENSHOTS) {
          await page.screenshot({
            path: `${process.env.CREDIT_SCREENSHOTS}/${locale}-${width}-${path.split("/").pop()}.png`,
            fullPage: false,
          });
        }
      }
    });
  }
}

for (const locale of ["fr", "ar"] as const) {
  for (const width of [360, 1280]) {
    test(`${locale} standalone public 404 credit at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      expect((await page.goto(`/${locale}/unknown-credit-page`))?.status()).toBe(404);
      const credit = page.getByRole("link", { name: /M\. Abdellahi Haibelty/ });
      await expect(credit).toHaveCount(developerUrl ? 1 : 0);
      if (developerUrl) {
        await expect(credit).toHaveAttribute("target", "_blank");
        await expect(credit).toHaveAttribute("rel", "noopener");
      }
      await expect(page.locator("footer")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await expectNoAccessibilityViolations(page);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      if (process.env.CREDIT_SCREENSHOTS) {
        await page.screenshot({
          path: `${process.env.CREDIT_SCREENSHOTS}/${locale}-${width}-404.png`,
        });
      }
    });
  }
}
