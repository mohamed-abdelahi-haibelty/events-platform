import { mkdir } from "node:fs/promises";

import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { BASE_UI_FOCUS_GUARDS, expectNoAccessibilityViolations } from "./helpers/axe";
import { waitForWorker } from "./helpers/pwa";
import { decodeQrScreenshot, pngSize } from "./helpers/qr";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

const SCREENS = "/tmp/hec-card-screens";
const card = (page: Page) => page.getByTestId("registration-card");
const MM = 96 / 25.4;

/** Opens the enlarged QR, reads it from a screenshot and checks it is the card's token. */
async function expectEnlargedQrScans(page: Page, name: string) {
  const token = await page.getByTestId("card-qr").getAttribute("data-token");
  const trigger = page.getByRole("button", { name });
  await trigger.click();
  const view = page.getByTestId("qr-fullscreen");
  await expect(view).toBeVisible();
  const plate = page.getByTestId("qr-plate");
  expect((await plate.boundingBox())?.width).toBeLessThanOrEqual(310);
  expect(await decodeQrScreenshot(page, plate)).toBe(token);
  return { view, trigger };
}

test.describe("card by its link", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("opens without signing in, with the QR when the event has the option", async ({
    page,
  }, testInfo) => {
    const event = await seedRegistrationEvent({ title: "English Night", qrEnabled: true });
    const token = await insertRegistration(event.id, { first: "Sara", last: "Al Harbi" });
    const response = await page.goto(`/fr/carte/${token}`);
    expect(response?.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    expect(response?.headers()["cache-control"]).toContain("private");
    await expect(card(page)).toHaveAttribute("data-state", "valid");
    await expect(card(page)).toContainText("Sara");
    await expect(card(page)).toContainText("Al Harbi");
    await expect(card(page)).toContainText("Forum des études");
    await expect(card(page)).toContainText("Events.mr");
    await expect(page.getByTestId("card-qr")).toHaveAttribute("data-token", /^v1\./);
    await expect(page.getByText(/Ouverte par votre lien personnel/)).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);

    // The enlarged code for the door: full screen and scannable.
    const { view } = await expectEnlargedQrScans(page, "Agrandir le QR pour l’entrée");
    await expect(page.getByRole("dialog")).toContainText("Montrez ce code à l’entrée");
    await expect(view).toContainText("Sara Al Harbi");
    if (testInfo.project.name === "mobile-chromium") {
      await mkdir(SCREENS, { recursive: true });
      await page.screenshot({ path: `${SCREENS}/fr-valid.png`, fullPage: true });
    }
  });

  // Split from the journey above: each accessibility scan is heavy on a busy machine.
  test("the card and its enlarged QR are accessible and keyboard-operable", async ({ page }) => {
    const event = await seedRegistrationEvent({ title: "English Night", qrEnabled: true });
    const token = await insertRegistration(event.id, { first: "Sara", last: "Al Harbi" });
    await page.goto(`/fr/carte/${token}`);
    await expect(card(page)).toHaveAttribute("data-state", "valid");
    const trigger = page.getByRole("button", { name: "Agrandir le QR pour l’entrée" });
    const view = page.getByTestId("qr-fullscreen");
    await trigger.click();
    await expect(view).toBeVisible();
    await expectNoAccessibilityViolations(page, { exclude: BASE_UI_FOCUS_GUARDS });
    // Escape closes and gives focus back; it opens again and still scans.
    await page.keyboard.press("Escape");
    await expect(view).toBeHidden();
    await expect(trigger).toBeFocused();
    await expectEnlargedQrScans(page, "Agrandir le QR pour l’entrée");
    await page.getByRole("button", { name: "Fermer" }).click();
    await expect(view).toBeHidden();
    await expectNoAccessibilityViolations(page);
  });

  test("an Arabic name renders in RTL; QR and reference stay LTR", async ({ page }, testInfo) => {
    const event = await seedRegistrationEvent({
      title: "Forum des études",
      titleAr: "منتدى الدراسات",
      qrEnabled: true,
    });
    const token = await insertRegistration(event.id, { first: "سارة", last: "الحربي" });
    await page.goto(`/ar/cards/${token}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(card(page)).toContainText("سارة");
    await expect(card(page)).toContainText("الحربي");
    await expect(card(page)).toContainText("منتدى الدراسات");
    await expect(page.getByTestId("card-qr")).toHaveAttribute("dir", "ltr");
    await expect(page.getByTestId("card-reference")).toHaveAttribute("dir", "ltr");
    await expect(card(page).getByText("سارة", { exact: true })).toBeVisible();
    const { view } = await expectEnlargedQrScans(page, "تكبير رمز QR عند الدخول");
    await page.keyboard.press("Escape");
    await expect(view).toBeHidden();
    if (testInfo.project.name === "mobile-chromium") {
      await mkdir(SCREENS, { recursive: true });
      await page.screenshot({ path: `${SCREENS}/ar-valid.png`, fullPage: true });
    }
  });

  test("the Arabic card and its enlarged QR are accessible", async ({ page }) => {
    const event = await seedRegistrationEvent({
      title: "Forum des études",
      titleAr: "منتدى الدراسات",
      qrEnabled: true,
    });
    const token = await insertRegistration(event.id, { first: "سارة", last: "الحربي" });
    await page.goto(`/ar/cards/${token}`);
    await expect(card(page)).toContainText("سارة");
    await expectNoAccessibilityViolations(page);
    await page.getByRole("button", { name: "تكبير رمز QR عند الدخول" }).click();
    await expect(page.getByTestId("qr-fullscreen")).toBeVisible();
    await expectNoAccessibilityViolations(page, { exclude: BASE_UI_FOCUS_GUARDS });
  });

  test("without the QR option: the reference for manual validation", async ({ page }) => {
    const event = await seedRegistrationEvent({ title: "Atelier sans QR" });
    const token = await insertRegistration(event.id, { first: "Amadou", last: "Ba" });
    await page.goto(`/fr/carte/${token}`);
    await expect(card(page)).toHaveAttribute("data-state", "no_qr");
    await expect(page.getByTestId("card-qr")).toHaveCount(0);
    await expect(card(page)).toContainText("Validation manuelle");
  });

  test("a cancelled registration's card shows no QR", async ({ page }, testInfo) => {
    const event = await seedRegistrationEvent({ title: "Soirée annulée", qrEnabled: true });
    const token = await insertRegistration(
      event.id,
      { first: "Mariem", last: "Sall" },
      "cancelled",
    );
    await page.goto(`/fr/carte/${token}`);
    await expect(card(page)).toHaveAttribute("data-state", "cancelled");
    await expect(page.getByTestId("card-qr")).toHaveCount(0);
    await expect(card(page)).toContainText("Inscription annulée le");
    if (testInfo.project.name === "mobile-chromium") {
      await mkdir(SCREENS, { recursive: true });
      await page.screenshot({ path: `${SCREENS}/fr-cancelled.png`, fullPage: true });
    }
  });

  test("after the event's last day: the thank-you and no QR", async ({ page }) => {
    const event = await seedRegistrationEvent({
      title: "Soirée passée",
      qrEnabled: true,
      startsInDays: -3,
    });
    const token = await insertRegistration(event.id, { first: "Aïcha", last: "Kane" });
    await page.goto(`/fr/carte/${token}`);
    await expect(card(page)).toHaveAttribute("data-state", "past");
    await expect(page.getByTestId("card-qr")).toHaveCount(0);
    await expect(card(page)).toContainText("Merci d’être venu·e !");
    await expect(page.getByRole("button", { name: /Agrandir le QR/ })).toHaveCount(0);
  });

  test("an unknown token shows the not-found page", async ({ page }) => {
    await page.goto("/fr/carte/AAAAAAAAAAAAAAAAAAAAAA");
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  });
});

test.describe("printing and the image", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  test("prints at 105 × 148 mm on A4 with crop marks; ink saving is remembered", async ({
    page,
    browserName,
  }) => {
    const event = await seedRegistrationEvent({ title: "Carte imprimée", qrEnabled: true });
    const token = await insertRegistration(event.id, { first: "Sara", last: "Al Harbi" });
    await page.goto(`/fr/carte/${token}`);
    await expect(card(page)).toBeVisible();

    await page.emulateMedia({ media: "print" });
    const box = await card(page).boundingBox();
    expect(Math.abs((box?.width ?? 0) / MM - 105)).toBeLessThanOrEqual(0.5);
    expect(Math.abs((box?.height ?? 0) / MM - 148)).toBeLessThanOrEqual(0.5);
    const mark = await page.locator(".cp-mark-ts").boundingBox();
    expect(mark?.width).toBeCloseTo(6 * MM, 0);
    expect(Math.round(((box?.x ?? 0) - (mark?.x ?? 0) - (mark?.width ?? 0)) / MM)).toBe(3);
    await expect(page.getByText("Imprimez à 100 % · taille réelle")).toBeVisible();
    await expect(page.getByText(/^Réf\. .+ · imprimée le \d{2}\/\d{2}\/\d{4}$/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Imprimer" })).toBeHidden();
    const lime = await page
      .locator(".rc-top")
      .evaluate((node) => getComputedStyle(node).backgroundColor);
    if (browserName === "chromium") {
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      const text = pdf.toString("latin1");
      expect(text.match(/\/Type\s*\/Page[^s]/g)).toHaveLength(1);
      expect(text).toMatch(/MediaBox\s*\[0 0 594\.9\d* 841\.9\d*\]/);
    }

    // "Économiser l'encre": white top in print, kept on this device only.
    await page.emulateMedia({ media: "screen" });
    await page.getByRole("button", { name: "Imprimer" }).click();
    await page.getByRole("switch", { name: /Économiser l’encre/ }).click();
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-print-eco", "");
    await page.emulateMedia({ media: "print" });
    const eco = await page
      .locator(".rc-top")
      .evaluate((node) => getComputedStyle(node).backgroundColor);
    expect(eco).toBe("rgb(255, 255, 255)");
    expect(eco).not.toBe(lime);
  });

  test("without file sharing, the image downloads, A6 at 300 dpi", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "canShare", { value: undefined });
    });
    const event = await seedRegistrationEvent({ title: "Carte en image", qrEnabled: true });
    const token = await insertRegistration(event.id, { first: "Sara", last: "Al Harbi" });
    await page.goto(`/fr/carte/${token}`);
    await expect(card(page)).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Image" }).click(),
    ]);
    const path = await download.path();
    const { readFile } = await import("node:fs/promises");
    expect(pngSize(await readFile(path))).toEqual({ width: 1240, height: 1748 });
  });

  /** Stands in for the phone's share sheet; `refusals` first answers like a late tap. */
  async function stubShareSheet(page: Page, refusals: number) {
    await page.addInitScript((refused) => {
      const state = { refused, shared: [] as number[][] };
      Object.assign(window, { shareSheet: state });
      Object.defineProperty(Navigator.prototype, "canShare", { value: () => true });
      Object.defineProperty(Navigator.prototype, "share", {
        value: async ({ files }: { files: File[] }) => {
          if (state.refused-- > 0) throw new DOMException("No user activation", "NotAllowedError");
          for (const file of files)
            state.shared.push([...new Uint8Array(await file.arrayBuffer())]);
        },
      });
    }, refusals);
  }

  const sharedImages = (page: Page) =>
    page.evaluate(
      () => (window as unknown as { shareSheet: { shared: number[][] } }).shareSheet.shared,
    );

  test("on a phone, the image opens the share sheet, A6 at 300 dpi", async ({ page }) => {
    await stubShareSheet(page, 0);
    const event = await seedRegistrationEvent({ title: "Carte partagée", qrEnabled: true });
    const token = await insertRegistration(event.id, { first: "Sara", last: "Al Harbi" });
    await page.goto(`/fr/carte/${token}`);
    await expect(card(page)).toBeVisible();
    await page.getByRole("button", { name: "Image" }).click();
    await expect.poll(async () => (await sharedImages(page)).length).toBe(1);
    const [image] = await sharedImages(page);
    expect(pngSize(Buffer.from(image ?? []))).toEqual({ width: 1240, height: 1748 });
  });

  test("when the phone refuses a late share, the next tap shares the image", async ({ page }) => {
    await stubShareSheet(page, 1);
    const event = await seedRegistrationEvent({ title: "Carte à réessayer", qrEnabled: true });
    const token = await insertRegistration(event.id, { first: "Sara", last: "Al Harbi" });
    await page.goto(`/fr/carte/${token}`);
    await expect(card(page)).toBeVisible();
    await page.getByRole("button", { name: "Image" }).click();
    const retry = page.getByRole("button", { name: "Touchez pour enregistrer" });
    await expect(retry).toBeEnabled();
    await retry.click();
    await expect.poll(async () => (await sharedImages(page)).length).toBe(1);
    await expect(page.getByRole("button", { name: "Image" })).toBeVisible();
  });
});

test.describe("offline card", () => {
  test.use({ serviceWorkers: "allow", viewport: { width: 360, height: 800 } });
  test.skip(({ browserName }) => browserName !== "chromium", "Offline journeys run in Chromium");

  test("register → open the card → offline → the account still opens it", async ({
    page,
    context,
  }) => {
    const event = await seedRegistrationEvent({ title: "Nuit des sciences", qrEnabled: true });
    await completeProfile(await authenticate(page));
    await page.goto("/fr");
    await waitForWorker(page);

    await page.goto(`/fr/evenements/${event.slug}/inscription`);
    await page.locator("[data-consent]").getByRole("checkbox").click();
    await page.getByRole("button", { name: "S’inscrire" }).click();
    await page.getByRole("link", { name: "Voir ma carte" }).click();
    await expect(page).toHaveURL(/\/fr\/carte\/[A-Za-z0-9_-]{22}$/);
    const cardUrl = new URL(page.url()).pathname;
    await expect(card(page)).toHaveAttribute("data-state", "valid");
    await expect(page.getByTestId("card-offline-status")).toContainText("Disponible hors ligne");

    // The account list, synced to the device.
    await page.goto("/fr/inscriptions");
    await expect(page.getByTestId("my-events")).toContainText("Nuit des sciences");
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const cache = await caches.open("hec-user-v1");
          return (await cache.keys()).map((request) => new URL(request.url).pathname);
        }),
      )
      .toEqual(expect.arrayContaining([cardUrl, "/fr/inscriptions"]));

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText("Hors connexion : voici les cartes")).toBeVisible();
    await page.getByRole("link", { name: /Nuit des sciences/ }).click();
    await expect(page).toHaveURL(cardUrl);
    await expect(card(page)).toHaveAttribute("data-state", "valid");
    await expect(page.getByTestId("card-qr")).toBeVisible();
    // The enlarged code works from the saved card, offline.
    await expectEnlargedQrScans(page, "Agrandir le QR pour l’entrée");
    await context.setOffline(false);
  });
});

const SHOW_STANDARD = { fr: "Voir la carte standard", ar: "عرض البطاقة القياسية" } as const;

test.describe("standard template preview", () => {
  test.use({ viewport: { width: 360, height: 800 } });
  for (const locale of ["fr", "ar"] as const) {
    test(`administrator previews the standard card in ${locale}`, async ({ page }, testInfo) => {
      await authenticate(page, "admin", locale);
      await page.goto(`/${locale}/admin/templates`);
      const standard = page.locator('[data-template="standard"]');
      await expect(standard).toBeVisible();
      await standard.getByRole("button", { name: SHOW_STANDARD[locale] }).click();
      await expect(
        standard.getByTestId("template-preview").getByTestId("registration-card"),
      ).toHaveCount(1);
      await expect(page.getByTestId("card-qr")).toHaveCount(1);
      await expectNoAccessibilityViolations(page);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      if (testInfo.project.name === "mobile-chromium") {
        await mkdir(SCREENS, { recursive: true });
        await page.screenshot({ path: `${SCREENS}/${locale}-templates.png`, fullPage: true });
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.screenshot({
          path: `${SCREENS}/${locale}-templates-desktop.png`,
          fullPage: true,
        });
      }
    });
  }
});
