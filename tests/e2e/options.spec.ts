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

test("the organizer taps once for the QR option, the agency calls and activates it: the card shows a QR", async ({
  browser,
  page,
}, testInfo) => {
  // Three people (participant, organizer, administrator) and several page loads.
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

  // From the event's dashboard to its options; one tap, no form: the account's number is known.
  await organizer.goto(`/fr/organizer/events/${event.id}/overview`);
  await organizer.getByRole("link", { name: /^Options/ }).click();
  await expect(
    organizer.getByRole("heading", { level: 1, name: "Options de l’événement" }),
  ).toBeVisible();
  const qr = organizer.getByTestId("option-qr_scan");
  await expect(qr).toHaveAttribute("data-stage", "available");
  await qr.getByRole("button", { name: "Je suis intéressé" }).click();
  await expect(qr).toHaveAttribute("data-stage", "pending");
  await expect(qr.getByTestId("pending")).toContainText("L’agence vous rappelle au");
  expect(await organizer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    360,
  );

  // My options: this event is listed with the QR request in progress.
  await organizer.goto("/fr/organizer/options");
  const row = organizer.getByTestId("option-event").filter({ hasText: title });
  await expect(row.locator('[data-stage="pending"]')).toHaveCount(1);
  // The other option can still be asked for here, then withdrawn.
  await row.getByTestId("request-custom_card").getByRole("button").click();
  await expect(row.locator('[data-stage="pending"]')).toHaveCount(2);
  // The confirmation stays while the pointer rests on it: leave it, and let it go.
  await organizer.mouse.move(0, 0);
  await expect(organizer.locator("[data-sonner-toast]")).toHaveCount(0, { timeout: 15_000 });
  await row
    .getByTestId("cell-custom_card")
    .getByRole("button", { name: /^Annuler/ })
    .click();
  await expect(row.getByTestId("request-custom_card")).toContainText("Non ajoutée");

  // The administrator finds who to call in the queue and activates after the call.
  const adminContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const admin = await adminContext.newPage();
  await authenticate(admin, "admin", "fr");
  await admin.goto("/fr/admin/options");
  await admin.getByLabel("Organisateur, événement ou téléphone").fill(title);
  await admin.getByRole("button", { name: "Rechercher" }).click();
  await admin.getByRole("link", { name: title }).first().click();
  await expect(admin.getByRole("heading", { level: 1, name: "Carte QR et scan" })).toBeVisible();
  await expect(
    admin.getByTestId("callback").getByRole("link", { name: "Appeler" }),
  ).toHaveAttribute("href", /^tel:\+222/);
  // The first call gets no answer: it is noted, for administrators only.
  await admin.getByText("Noter l’appel", { exact: true }).click();
  const call = admin.getByTestId("call-form");
  await call.getByText("Appelé, sans réponse").click();
  await call.getByRole("button", { name: "Demain" }).click();
  await call.getByLabel("Note (facultatif)").fill("Messagerie pleine");
  await call.getByRole("button", { name: "Enregistrer l’appel" }).click();
  await expect(admin.getByTestId("outcome")).toContainText("Appel noté.");
  await expect(admin.getByTestId("outcome")).toBeFocused();
  await expect(admin.getByTestId("calls")).toContainText("Messagerie pleine");
  await expect(admin.getByTestId("callback")).toContainText("Appelé, sans réponse");

  await admin
    .getByTestId("activate-form")
    .getByRole("button", { name: "Activer l’option" })
    .click();
  await expect(admin.getByTestId("outcome")).toContainText("Option activée.");

  // The price comes later: the deal is completed on the active option.
  await admin.getByText("Compléter l’accord", { exact: true }).click();
  const deal = admin.getByTestId("deal-form");
  await deal.getByLabel("Montant convenu (facultatif)").fill("15.000 MRU");
  await expect(deal).toContainText(/Sera noté : 15\s000/);
  await deal.getByText("Ajouter paiement et facture").click();
  await deal.getByText("Bankily", { exact: true }).click();
  await deal.getByRole("button", { name: "Enregistrer l’accord" }).click();
  await expect(admin.getByTestId("outcome")).toContainText("Accord enregistré.");
  await expect(admin.getByText("Modifier l’accord", { exact: true })).toBeVisible();
  // Switching it off takes a second press, with what it costs; nothing happens on "back".
  await admin.getByText("Désactiver l’option", { exact: true }).click();
  await admin.getByRole("button", { name: "Désactiver", exact: true }).click();
  await expect(admin.getByText("Le code QR disparaît de la carte de 1 inscrit")).toBeVisible();
  await admin.getByRole("button", { name: "Retour", exact: true }).click();

  // The organizer's page says it is active with the next step; the card now carries a QR.
  await organizer.goto(`/fr/organizer/events/${event.id}/options`);
  await expect(qr).toHaveAttribute("data-stage", "active");
  await expect(qr.getByRole("link", { name: "Inviter mes agents de scan" })).toBeVisible();
  await page.goto(`/fr/cards/${cardToken}`);
  await expect(card).toHaveAttribute("data-state", "valid");
  await expect(page.getByTestId("card-qr")).toHaveAttribute("data-token", /^v1\./);

  // Arabic, right to left, at 360 px.
  await organizer.goto(`/ar/organizer/events/${event.id}/options`);
  await expect(organizer.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(organizer.getByRole("heading", { level: 1, name: "خيارات الفعالية" })).toBeVisible();
  expect(await organizer.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    360,
  );
  await organizerContext.close();
  await adminContext.close();
});
