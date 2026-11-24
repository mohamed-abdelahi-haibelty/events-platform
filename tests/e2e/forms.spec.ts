import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { DEMO_CRASH_EMAIL, DEMO_FULL_EMAIL } from "../../src/app/[locale]/dev/form/schema";

async function fill(page: Page, email: string) {
  await page.getByLabel("Nom").fill("Sara");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("checkbox", { name: "J'accepte la politique de confidentialité" }).click();
}

/** The form's alert region (Next.js adds its own, empty, route announcer alert). */
function formAlert(page: Page) {
  return page.getByRole("alert").filter({ hasText: /\S/ });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/fr/dev/form");
  // Base UI wires the checkbox to its label when it hydrates.
  await expect(page.getByRole("checkbox", { name: /J'accepte/ })).toBeVisible();
});

test("client validation focuses the first invalid field before any request", async ({ page }) => {
  await page.getByLabel("E-mail").fill("nope");
  await page.getByRole("button", { name: "Envoyer" }).click();

  await expect(page.getByLabel("Nom")).toBeFocused();
  await expect(page.getByLabel("Nom")).toHaveAccessibleDescription("Au moins 2 caractères.");
  await expect(page.getByLabel("E-mail")).toHaveAccessibleDescription(
    "Saisissez une adresse e-mail valide.",
  );
});

test("a successful action is confirmed in place and with a toast", async ({ page }) => {
  await fill(page, "sara@example.com");
  await page.getByRole("button", { name: "Envoyer" }).click();

  await expect(page.getByText("Envoyé pour Sara.")).toBeVisible();
  await expect(page.getByText("Merci Sara !")).toBeVisible();
});

test("an expected failure is shown translated, above the submit button", async ({ page }) => {
  await fill(page, DEMO_FULL_EMAIL);
  await page.getByRole("button", { name: "Envoyer" }).click();

  await expect(formAlert(page)).toHaveText("Cet événement est complet.");
  await expect(page.getByLabel("E-mail")).toHaveValue(DEMO_FULL_EMAIL);
});

test("an unexpected failure is calm and carries no technical detail", async ({ page }) => {
  await fill(page, DEMO_CRASH_EMAIL);
  const response = page.waitForResponse((r) => r.request().method() === "POST");
  await page.getByRole("button", { name: "Envoyer" }).click();

  const body = await (await response).text();
  expect(body).not.toContain("demo failure");
  await expect(formAlert(page)).toHaveText(
    "Une erreur inattendue s'est produite. Réessayez dans un instant.",
  );
});

test("going offline shows the banner and blocks the action with a plain message", async ({
  page,
  context,
}) => {
  await fill(page, "sara@example.com");
  await context.setOffline(true);

  const banner = page.getByRole("status").filter({ hasText: "Hors connexion · Pas de réseau" });
  await expect(banner).toBeVisible();
  await page.getByRole("button", { name: "Envoyer" }).click();
  await expect(formAlert(page)).toContainText("Vous êtes hors connexion.");

  await context.setOffline(false);
  await expect(banner).toHaveCount(0);
});
