import { mkdir } from "node:fs/promises";

import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { chooseOption } from "./helpers/fields";
import { waitForWorker } from "./helpers/pwa";
import { decodeQrScreenshot } from "./helpers/qr";
import { giveEventTo } from "./helpers/registrants";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";

test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({ viewport: { width: 360, height: 800 }, serviceWorkers: "allow" });

const screens = ".verify/custom-card-screens";
const card = (page: Page) => page.getByTestId("registration-card");

test("an organizer reviews their event design before an issued QR card switches", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const label = `Atelier turquoise ${testInfo.project.name}`;
  const organizerName = `Studio ${testInfo.project.name}`;
  const template = `Turquoise ${testInfo.project.name}`;
  const event = await seedRegistrationEvent({
    title: label,
    titleAr: "ورشة الفيروز",
    organizerName,
    qrEnabled: true,
    customCardEnabled: true,
  });
  const adminContext = await browser.newContext({
    viewport: { width: 360, height: 800 },
    serviceWorkers: "block",
  });
  const organizerContext = await browser.newContext({
    viewport: { width: 360, height: 800 },
    serviceWorkers: "block",
  });
  const admin = await adminContext.newPage();
  const organizer = await organizerContext.newPage();
  const [organizerEmail, participant] = await Promise.all([
    authenticate(organizer, "user", "fr"),
    authenticate(page, "user", "fr"),
    authenticate(admin, "admin", "fr"),
  ]);
  await Promise.all([giveEventTo(event.id, organizerEmail), completeProfile(participant)]);
  const token = await insertRegistration(
    event.id,
    { first: "مريم", last: "سال" },
    "confirmed",
    participant,
  );
  const frCard = `/fr/carte/${token}`;
  const arCard = `/ar/cards/${token}`;
  const chromium = testInfo.project.name === "mobile-chromium";

  async function reviewScreen(target: Page, suffix: string) {
    expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    if (chromium) {
      await mkdir(screens, { recursive: true });
      await target.screenshot({ path: `${screens}/${suffix}.png`, fullPage: true });
    }
  }

  await page.goto(frCard);
  await expect(card(page)).toContainText("Events.mr");
  await expect(card(page)).toContainText(organizerName);
  if (chromium) {
    await waitForWorker(page);
    await page.reload();
    await expect(page.getByTestId("card-offline-status")).toBeVisible();
  }

  await admin.goto("/fr/admin/templates");
  await admin.getByRole("link", { name: "Nouveau modèle", exact: true }).click();
  await chooseOption(admin, admin.getByRole("combobox", { name: "Organisateur" }), organizerName);
  await admin.getByRole("textbox", { name: "Nom du modèle" }).fill(template);
  await admin.getByText("Disposition", { exact: true }).click();
  // The segmented choices are labels over visually hidden radios: click what people see.
  await admin.getByRole("radiogroup", { name: "Orientation" }).getByText("Paysage").click();
  await expect(admin.getByRole("radio", { name: "Paysage" })).toBeChecked();
  // Phones show the preview in a sheet; the wide-screen column stays hidden.
  await admin.getByRole("button", { name: "Voir la carte" }).click();
  const sheet = admin.getByRole("dialog");
  const preview = sheet.getByTestId("template-preview");
  await expect(preview.getByTestId("registration-card")).toHaveAttribute(
    "data-orientation",
    "landscape",
  );
  await expect(preview.getByTestId("card-qr")).toHaveCount(1);
  await reviewScreen(admin, "fr-editor");
  await sheet
    .getByRole("radiogroup", { name: "Langue de l’aperçu" })
    .getByText("Arabe", { exact: true })
    .click();
  await expect(preview.locator("[dir]").first()).toHaveAttribute("dir", "rtl");
  await reviewScreen(admin, "fr-editor-arabic-preview");
  await sheet.getByRole("button", { name: "Fermer l’aperçu" }).click();
  await admin.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(admin).toHaveURL(/edit=[0-9a-f-]+/);
  const adminUrl = new URL(admin.url());
  await admin.goto(`/ar${adminUrl.pathname.slice(3)}${adminUrl.search}`);
  await expect(admin.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(admin.getByRole("heading", { level: 1 })).toContainText(template);
  await reviewScreen(admin, "ar-editor");
  await admin.goto(adminUrl.pathname + adminUrl.search);
  await chooseOption(
    admin,
    admin.getByRole("combobox", { name: "Événement", exact: true }),
    new RegExp(label),
  );
  await reviewScreen(admin, "fr-admin-review");
  await admin.getByRole("button", { name: "Envoyer à l’organisateur", exact: true }).click();
  await expect(
    admin.getByRole("status").filter({ hasText: "Envoyé à l’organisateur" }),
  ).toBeVisible();
  await expect(admin.getByText("En attente de l’organisateur").first()).toBeVisible();

  await organizer.goto(`/ar/organizer/events/${event.id}/card-template`);
  await expect(card(organizer)).toBeVisible();
  await expect(card(organizer)).toContainText("ورشة الفيروز");
  await expect(card(organizer)).toContainText(organizerName);
  await expect(card(organizer)).not.toContainText("مريم سال");
  await reviewScreen(organizer, "ar-organizer-preview");

  await organizer.goto(`/fr/organizer/events/${event.id}/options`);
  await organizer.getByRole("link", { name: "Voir le modèle de carte", exact: true }).click();
  await expect(card(organizer)).toContainText(label);
  await expect(card(organizer)).toContainText("Palais des congrès");
  await reviewScreen(organizer, "fr-organizer-preview");
  await page.reload();
  await expect(card(page)).toContainText("Events.mr");

  const approve = organizer.getByRole("button", { name: "Approuver le modèle" });
  await expect(async () => {
    if (await approve.isVisible()) await approve.click();
    await expect(
      organizer.getByText("Ce modèle est utilisé sur les cartes des participants."),
    ).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await organizer.getByRole("button", { name: "Envoyer l’e-mail de mise à jour" }).click();
  await expect(
    organizer.getByText("L’envoi de la mise à jour a été mis en file d’attente."),
  ).toBeVisible();

  // A signed-in account refreshes the cached page even before the participant opens it.
  await page.goto("/fr/inscriptions");
  await expect(page.getByTestId("my-events")).toBeVisible();
  await expect(page.getByTestId("my-events")).toContainText(label);
  await reviewScreen(page, "fr-account");
  if (chromium) {
    await expect
      .poll(() =>
        page.evaluate(async (path) => {
          const saved = await caches.match(new URL(path, location.href).href);
          return (await saved?.text())?.includes('data-template="custom"') ?? false;
        }, frCard),
      )
      .toBe(true);
    await page.context().setOffline(true);
    await page.goto(frCard);
    await expect(card(page)).toHaveAttribute("data-template", "custom");
    await page.context().setOffline(false);
  }

  for (const [path, locale] of [
    [frCard, "fr"],
    [arCard, "ar"],
  ] as const) {
    await page.goto(path);
    await expect(card(page)).toHaveAttribute("data-template", "custom");
    await expect(card(page)).not.toContainText("Events.mr");
    await expect(card(page)).toContainText("مريم سال");
    const qr = page.getByTestId("card-qr");
    await expect(qr).toHaveAttribute("data-token", /^v1\./);
    expect(await decodeQrScreenshot(page, qr)).toBe(await qr.getAttribute("data-token"));
    await reviewScreen(page, `${locale}-participant`);
  }
  await page.goto("/ar/registrations");
  await expect(page.getByTestId("my-events")).toBeVisible();
  await expect(page.getByTestId("my-events")).toContainText("ورشة الفيروز");
  await reviewScreen(page, "ar-account");
  await organizer.goto(`/ar/organizer/events/${event.id}/card-template`);
  await expect(organizer.getByText("أُضيف التحديث إلى قائمة الإرسال.")).toBeVisible();
  await reviewScreen(organizer, "ar-resend");
  await adminContext.close();
  await organizerContext.close();
});
