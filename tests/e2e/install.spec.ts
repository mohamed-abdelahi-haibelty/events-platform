import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { BASE_UI_FOCUS_GUARDS, expectNoAccessibilityViolations } from "./helpers/axe";
import { closePushOffer } from "./helpers/push";
import { completeProfile, seedRegistrationEvent } from "./helpers/registrations";

test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

async function register(page: Page, slug: string, native = false) {
  await page.goto(`/fr/evenements/${slug}/inscription`);
  if (native) await captureNativePrompt(page);
  await page.locator("[data-consent]").getByRole("checkbox").click();
  await page.getByRole("button", { name: "S’inscrire" }).click();
}

async function captureNativePrompt(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const prompt = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
          prompt: () => Promise.resolve(),
          userChoice: Promise.resolve({ outcome: "dismissed" }),
        });
        window.dispatchEvent(prompt);
        return prompt.defaultPrevented;
      }),
    )
    .toBe(true);
}

function installSheet(page: Page, name = "Installer l’application") {
  return page.getByRole("dialog", { name });
}

for (const locale of ["fr", "ar"] as const) {
  test(`the menu opens the animated guide in ${locale} at 360 px`, async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const title = locale === "fr" ? "Installer l’application" : "تثبيت التطبيق";
    await page.goto(locale === "fr" ? "/fr/a-propos" : "/ar/about");
    await page.locator("header summary").filter({ visible: true }).click();
    await page.getByRole("link", { name: title }).click();
    await expect(page.locator("header details[open]")).toHaveCount(0);
    const sheet = installSheet(page, title);
    await expect(sheet).toBeVisible();
    // A phone stays on its page: the guide plays in the dialog, no link to copy.
    await expect(page).toHaveURL(/\/(a-propos|about)$/);
    const demo = sheet.getByRole("img");
    const first = browserName === "webkit" ? "ios-share" : "android-menu";
    await expect(demo).toHaveAttribute("data-scene", first);
    if (browserName === "webkit") await expect(demo).toHaveAttribute("data-toolbar", "bottom");
    await sheet
      .getByRole("button", { name: locale === "fr" ? "Étape suivante" : "الخطوة التالية" })
      .click();
    await expect(demo).toHaveAttribute(
      "data-scene",
      browserName === "webkit" ? "ios-add-row" : "android-install-row",
    );
    await expectNoAccessibilityViolations(page, { exclude: BASE_UI_FOCUS_GUARDS });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await sheet.getByRole("button", { name: locale === "fr" ? "Compris" : "فهمت" }).click();
    await expect(sheet).toHaveCount(0);
  });

  test(`the public guide works in ${locale} at 360 px`, async ({ page, browserName }, testInfo) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const title = locale === "fr" ? "Installer l’application" : "تثبيت التطبيق";
    await page.goto(`/${locale}/install`);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      new RegExp(`/${locale}/install$`),
    );
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "index, follow");
    await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    const ios = page.getByRole("tab", {
      name: locale === "fr" ? "iPhone et iPad" : "آيفون وآيباد",
    });
    if (browserName === "webkit") await expect(ios).toHaveAttribute("aria-selected", "true");
    await ios.click();
    await expect(ios).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(page.getByRole("img", { name: /Safari/ })).toHaveAttribute(
      "data-toolbar",
      "bottom",
    );
    await expectNoAccessibilityViolations(page);
    await page.screenshot({ path: testInfo.outputPath(`install-${locale}.png`), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    const desktopLabel = locale === "fr" ? "Ordinateur" : "الكمبيوتر";
    await page.getByRole("tab", { name: desktopLabel }).click();
    await expect(page.getByRole("tabpanel", { name: desktopLabel })).toContainText("Edge");
  });

  test(`the native button keeps the FAQ in place in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`/${locale}/install`);
    const android = page.getByRole("tab", { name: locale === "fr" ? "Android" : "أندرويد" });
    await android.click();
    await expect(android).toHaveAttribute("aria-selected", "true");
    await page.evaluate(() => document.fonts.ready);
    const button = page
      .getByRole("tabpanel")
      .getByRole("button", { name: locale === "fr" ? "Installer" : "تثبيت", exact: true });
    await expect(button).toHaveCount(0);
    const faq = page.locator("main dl");
    const initial = await faq.boundingBox();
    expect(initial).not.toBeNull();

    await captureNativePrompt(page);
    await expect(button).toBeVisible();
    expect(await faq.boundingBox()).toMatchObject({ y: initial?.y });
  });
}

test("WhatsApp gets a one-tap way out to the real browser on arrival", async ({
  browser,
  page,
  browserName,
}) => {
  const ua = await page.evaluate(() => navigator.userAgent);
  const context = await browser.newContext({
    userAgent: `${ua} WhatsApp/2.24.22`,
    reducedMotion: "reduce",
  });
  try {
    const embedded = await context.newPage();
    await embedded.goto("/fr/install");
    await expect(embedded.getByRole("tab", { name: "Navigateur intégré" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(embedded.getByText(/Dans WhatsApp/)).toBeVisible();
    const escape = embedded.getByRole("link", {
      name: browserName === "webkit" ? "Ouvrir dans Safari" : "Ouvrir dans Chrome",
    });
    await expect(escape).toHaveAttribute(
      "href",
      browserName === "webkit"
        ? /^x-safari-https:\/\/[^/]+\/fr\/install$/
        : /^intent:\/\/[^/]+\/fr\/install#Intent;scheme=https;package=com\.android\.chrome;/,
    );
    await expect(embedded.getByRole("button", { name: "Copier le lien" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("the calendar waits for a second session and respects the 30-day dismissal", async ({
  context,
  page,
}) => {
  const banner = (target: Page) => target.getByText("Ouvrez le calendrier en un geste.");
  await page.goto("/fr/evenements");
  await expect(banner(page)).toHaveCount(0);
  await page.reload();
  await expect(banner(page)).toHaveCount(0);

  const second = await context.newPage();
  await second.goto("/fr/evenements");
  await expect(banner(second)).toBeVisible();
  await second.getByRole("button", { name: "Plus tard" }).click();
  await expect(banner(second)).toHaveCount(0);
  const third = await context.newPage();
  await third.goto("/fr/evenements");
  await expect
    .poll(() => third.evaluate(() => sessionStorage.getItem("hec-install-v1:visit")))
    .toBe("1");
  await expect(banner(third)).toHaveCount(0);
  await third.close();

  await second.evaluate(() =>
    localStorage.setItem("hec-install-v1:dismissed", String(Date.now() - 31 * 86_400_000)),
  );
  const afterQuietPeriod = await context.newPage();
  await afterQuietPeriod.goto("/fr/evenements");
  await expect(banner(afterQuietPeriod)).toBeVisible();
});

test("first registration earns the platform sheet and dismissing it keeps later registrations quiet", async ({
  page,
  browserName,
}) => {
  const first = await seedRegistrationEvent({ title: "Rencontre à installer" });
  const second = await seedRegistrationEvent({ title: "Rencontre suivante" });
  await completeProfile(await authenticate(page));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/fr/evenements/${first.slug}/inscription`);
  if (browserName === "chromium") await captureNativePrompt(page);
  await expect(installSheet(page)).toHaveCount(0);
  await page.locator("[data-consent]").getByRole("checkbox").click();
  await page.getByRole("button", { name: "S’inscrire" }).click();
  await expect(installSheet(page)).toBeVisible();
  if (browserName === "webkit") {
    await expect(installSheet(page).getByRole("img", { name: /Safari/ })).toHaveAttribute(
      "data-toolbar",
      "bottom",
    );
  }
  await expectNoAccessibilityViolations(page, { exclude: BASE_UI_FOCUS_GUARDS });
  await installSheet(page)
    .getByRole("button", { name: browserName === "webkit" ? "Compris" : "Installer", exact: true })
    .click();
  await expect(installSheet(page)).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => Boolean(localStorage.getItem("hec-install-v1:dismissed"))))
    .toBe(true);
  await register(page, second.slug);
  await closePushOffer(page);
  await expect(page.getByRole("heading", { name: "C’est fait !" })).toBeVisible();
  await expect(installSheet(page)).toHaveCount(0);
});

test("standalone launch lands on the calendar or My events and shows the offline tip once", async ({
  page,
  browserName,
}) => {
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const result = matchMedia(query);
      return query === "(display-mode: standalone)"
        ? new Proxy(result, {
            get: (target, key) => (key === "matches" ? true : Reflect.get(target, key, target)),
          })
        : result;
    };
  });
  await page.goto("/fr/launch?source=pwa");
  await expect(page).toHaveURL(/\/fr\/evenements$/);
  const tip = page.getByText(
    "Ouvrez votre carte une fois avec Internet pour la retrouver hors ligne.",
  );
  await expect(tip).toBeVisible();
  await page.reload();
  await expect(tip).toHaveCount(0);
  await completeProfile(await authenticate(page));
  await page.goto("/fr/launch?source=pwa");
  await expect(page).toHaveURL(/\/fr\/inscriptions$/);
  const event = await seedRegistrationEvent({ title: "Rencontre en mode autonome" });
  await register(page, event.slug, browserName === "chromium");
  await closePushOffer(page);
  await expect(page.getByRole("heading", { name: "C’est fait !" })).toBeVisible();
  await expect(installSheet(page)).toHaveCount(0);
});

test("on a desktop screen the guide offers a code for the phone and both phone guides", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/fr/install");
  await expect(
    page.getByRole("heading", { level: 1, name: "Installer l’application" }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: "Code QR vers ce guide" })).toBeVisible();
  await expect(page.getByText("Scannez avec votre téléphone")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "iPhone et iPad" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Android" })).toBeVisible();
  await expect(page.getByText("J-3 et J-1, par e-mail.")).toBeVisible();
  // The per-device tabs are the phone layout.
  await expect(page.getByRole("tablist")).toBeHidden();
  await expectNoAccessibilityViolations(page);
});
