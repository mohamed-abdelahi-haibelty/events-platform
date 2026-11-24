import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { giveEventTo } from "./helpers/registrants";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

test("the organizer requests the QR option, the agency quotes, is paid and activates it: the card shows a QR", async ({
  browser,
  page,
}, testInfo) => {
  // Three people (participant, organizer, administrator) and seven page loads.
  test.setTimeout(150_000);
  const title = `Nuit des métiers ${testInfo.project.name}`;
  const event = await seedRegistrationEvent({ title });
  const cardToken = await insertRegistration(event.id, { first: "Mariem", last: "Sall" });
  const card = page.getByTestId("registration-card");
  // Before: the free plan, a card without QR.
  await page.goto(`/fr/cards/${cardToken}`);
  await expect(card).toHaveAttribute("data-state", "no_qr");

  const organizerContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const organizer = await organizerContext.newPage();
  const organizerEmail = await authenticate(organizer, "user", "fr");
  await completeProfile(organizerEmail);
  await giveEventTo(event.id, organizerEmail);

  // The organizer opens the options from the event's dashboard and asks for a quote.
  await organizer.goto(`/fr/organizer/events/${event.id}/overview`);
  await organizer.getByRole("link", { name: /Options/ }).click();
  await expect(
    organizer.getByRole("heading", { level: 1, name: "Options payantes" }),
  ).toBeVisible();
  await expect(organizer.getByTestId("current-plan")).toContainText("Gratuite");
  const qr = organizer.getByTestId("option-qr_scan");
  await expect(qr).toContainText("Non demandée");
  await qr.getByLabel("Votre message (facultatif)").fill("Environ 300 personnes, une soirée.");
  await qr.getByRole("button", { name: "Demander un devis" }).click();
  await expect(qr).toContainText("L’agence prépare votre devis");
  await expect(qr).toContainText("Demandée");
  expect(await organizer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    360,
  );

  // The administrator finds it in the queue and sends a quote.
  const adminContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const admin = await adminContext.newPage();
  await authenticate(admin, "admin", "fr");
  await admin.goto("/fr/admin/options");
  await admin.getByRole("link", { name: title }).first().click();
  await expect(admin.getByRole("heading", { level: 1, name: "Carte QR et scan" })).toBeVisible();
  await expect(admin.getByText("Environ 300 personnes, une soirée.").first()).toBeVisible();
  const quote = admin.getByTestId("quote-form");
  await quote.getByLabel("Montant").fill("15 000");
  await quote.getByRole("button", { name: "Envoyer le devis" }).click();
  await expect(quote).toContainText("Devis envoyé à l’organisateur.");

  // The organizer sees the quote and accepts it.
  await organizer.reload();
  await expect(qr.getByTestId("quote")).toContainText(/15[\s  .]?000/);
  await expect(qr).toContainText("aucun paiement en ligne");
  await qr.getByRole("button", { name: "Accepter le devis" }).click();
  await expect(qr).toContainText("Devis accepté. Réglez l’agence");

  // The administrator records the payment with the invoice number; activation goes with it.
  await admin.reload();
  const payment = admin.getByTestId("payment-form");
  await payment.getByLabel("Moyen de paiement").fill("Virement");
  await payment.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(payment.getByLabel("Numéro de facture HEC")).toHaveAttribute("aria-invalid", "true");
  await payment.getByLabel("Numéro de facture HEC").fill("HEC-2026-0012");
  await payment.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(admin.getByText("Option activée").first()).toBeVisible();
  await expect(admin.getByRole("button", { name: "Désactiver" })).toBeVisible();

  // The organizer's page says it is active; the participant's card now carries a QR.
  await organizer.reload();
  await expect(qr).toContainText("Active");
  await expect(qr).toContainText("Facture HEC-2026-0012");
  await expect(organizer.getByTestId("current-plan")).toContainText("Carte QR et scan");
  await page.goto(`/fr/cards/${cardToken}`);
  await expect(card).toHaveAttribute("data-state", "valid");
  await expect(page.getByTestId("card-qr")).toHaveAttribute("data-token", /^v1\./);

  // Arabic, right to left, at 360 px.
  await organizer.goto(`/ar/organizer/events/${event.id}/options`);
  await expect(organizer.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(
    organizer.getByRole("heading", { level: 1, name: "الخيارات المدفوعة" }),
  ).toBeVisible();
  expect(await organizer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    360,
  );
  await organizerContext.close();
  await adminContext.close();
});
