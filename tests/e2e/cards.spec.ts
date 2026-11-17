import { mkdir } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { waitForWorker } from "./helpers/pwa";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

const SCREENS = "/tmp/hec-card-screens";
const card = (page: Page) => page.getByTestId("registration-card");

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
    await expect(card(page)).toContainText("HEC Événements");
    await expect(page.getByTestId("card-qr")).toHaveAttribute("data-token", /^v1\./);
    await expect(page.getByText(/Ouverte par votre lien personnel/)).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);

    // The enlarged code for the door.
    await page.getByRole("button", { name: "Agrandir le QR pour l’entrée" }).click();
    await expect(page.getByRole("dialog")).toContainText("Présentez ce code à l’entrée");
    await page.getByRole("button", { name: "Fermer" }).click();
    await expectNoAccessibilityViolations(page);
    if (testInfo.project.name === "mobile-chromium") {
      await mkdir(SCREENS, { recursive: true });
      await page.screenshot({ path: `${SCREENS}/fr-valid.png`, fullPage: true });
    }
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
    await expectNoAccessibilityViolations(page);
    if (testInfo.project.name === "mobile-chromium") {
      await mkdir(SCREENS, { recursive: true });
      await page.screenshot({ path: `${SCREENS}/ar-valid.png`, fullPage: true });
    }
  });

  test("without the QR option: the reference for manual validation", async ({ page }) => {
    const event = await seedRegistrationEvent({ title: "Atelier sans QR" });
    const token = await insertRegistration(event.id, { first: "Amadou", last: "Ba" });
    await page.goto(`/fr/carte/${token}`);
    await expect(card(page)).toHaveAttribute("data-state", "manual");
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

  test("an unknown token shows the not-found page", async ({ page }) => {
    await page.goto("/fr/carte/AAAAAAAAAAAAAAAAAAAAAA");
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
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
    await expect(page.getByTestId("my-cards")).toContainText("Nuit des sciences");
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
    await context.setOffline(false);
  });
});

test.describe("standard template preview", () => {
  test.use({ viewport: { width: 360, height: 800 } });
  for (const locale of ["fr", "ar"] as const) {
    test(`administrator previews the standard card in ${locale}`, async ({ page }, testInfo) => {
      await authenticate(page, "admin", locale);
      await page.goto(`/${locale}/admin/templates`);
      await expect(page.locator('[data-template="standard"]')).toBeVisible();
      await expect(
        page.getByTestId("template-preview").getByTestId("registration-card"),
      ).toHaveCount(2);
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
