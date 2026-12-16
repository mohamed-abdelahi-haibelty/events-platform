import { readFile } from "node:fs/promises";

import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate, expireResendCooldown, readSignInCode } from "./helpers/auth";
import { giveEventTo } from "./helpers/registrants";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
// Its own client address: the code requests stay out of the suite's shared per-IP budget.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.41" } });

/** Asks for a code; retried, since a tap before hydration does not submit the form yet. */
async function requestCode(page: Page, button: Locator) {
  const code = page.locator('input[name="code"]');
  await expect(async () => {
    if (!(await code.isVisible())) await button.click();
    await expect(code).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
}

async function enterCode(page: Page, email: string) {
  const code = page.locator('input[name="code"]');
  await expect(code).toBeVisible();
  await code.fill(await readSignInCode(email));
}

test("a participant downloads their data, deletes the account, and is erased by an admin", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const event = await seedRegistrationEvent({ title: "Forum des anciens", startsInDays: -10 });
  const email = await authenticate(page);
  await completeProfile(email);
  await insertRegistration(event.id, { first: "Aïcha", last: "Mint Ahmed" }, "confirmed", email);

  // Download, after a fresh code.
  await page.goto("/fr/profil/donnees");
  await expect(page.getByRole("heading", { level: 1, name: "Mes données" })).toBeVisible();
  const download = page.getByRole("region", { name: "Télécharger mes données" });
  await requestCode(page, download.getByRole("button", { name: "Recevoir un code par e-mail" }));
  await enterCode(page, email);
  await download.getByRole("button", { name: "Confirmer" }).click();
  const fileEvent = page.waitForEvent("download");
  await download.getByRole("link", { name: /JSON/ }).click();
  const file = await fileEvent;
  const data = JSON.parse(await readFile((await file.path()) ?? "", "utf8"));
  expect(data.profile.email).toBe(email);
  expect(data.registrations).toHaveLength(1);

  // Deletion, after another fresh code: the account is deactivated at once.
  await expireResendCooldown(email);
  const deletion = page.getByTestId("privacy-delete");
  await requestCode(page, deletion.getByRole("button", { name: "Recevoir un code par e-mail" }));
  await enterCode(page, email);
  await deletion.getByRole("checkbox").click();
  await deletion.getByRole("button", { name: "Supprimer mon compte" }).click();
  await expect(page).toHaveURL(/\/fr\/compte-supprime$/);
  await expect(page.getByRole("heading", { level: 1, name: "Compte désactivé" })).toBeVisible();

  // Signing in again is refused while the request is open.
  await page.context().clearCookies();
  await expireResendCooldown(email);
  await page.goto("/fr/connexion");
  await page.locator('input[name="email"]').fill(email);
  await requestCode(page, page.locator('form button[type="submit"]'));
  await enterCode(page, email);
  await page.locator("form").last().locator('button[type="submit"]').click();
  await expect(page.getByText("Ce compte est en cours de suppression")).toBeVisible();
  await expect(page).toHaveURL(/\/fr\/connexion/);

  // An administrator closes the request: the account is erased.
  await authenticate(page, "admin");
  await page.goto("/fr/admin/data-requests");
  // The queue comes first; a request received by phone is recorded from a side sheet.
  await page.getByRole("button", { name: "Enregistrer une demande" }).click();
  const intake = page.getByRole("dialog", { name: "Nouvelle demande" });
  await expect(intake.getByLabel("Adresse du compte")).toBeVisible();
  await intake.getByRole("button", { name: "Fermer" }).click();
  await expect(intake).toBeHidden();
  // The person is found by e-mail, and the request shows the time left.
  await page.getByRole("searchbox", { name: "Rechercher par e-mail" }).fill(email);
  await page.getByRole("button", { name: "Rechercher", exact: true }).click();
  await expect(page.getByText(/Encore \d+ jours?/).filter({ visible: true })).toBeVisible();
  await page.getByRole("link", { name: email }).first().click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Suppression du compte" }),
  ).toBeVisible();
  const handling = page.getByTestId("data-request-handling");
  await handling.getByLabel("Note de clôture").fill("Compte effacé à la demande de la personne.");
  await handling.getByRole("button", { name: "Effacer le compte et clore" }).click();
  await expect(page.getByTestId("data-request-person")).toContainText("Ce compte est effacé.");

  // The organizer still counts the registration, without a name.
  const organizer = await authenticate(page);
  await giveEventTo(event.id, organizer);
  await page.goto(`/fr/organizer/events/${event.id}/registrants`);
  await expect(page.getByText("Participant anonymisé").first()).toBeVisible();
  await expect(page.getByText("Mint Ahmed")).toHaveCount(0);
});
