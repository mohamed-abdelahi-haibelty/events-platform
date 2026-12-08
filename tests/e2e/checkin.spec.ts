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
test.use({ viewport: { width: 360, height: 800 } });

test("the organizer validates by phone, undoes, and registers a walk-in marked present", async ({
  page,
}) => {
  // The event is on today.
  const event = await seedRegistrationEvent({ title: "Soirée des écoles", startsInDays: 0 });
  await insertRegistration(event.id, { first: "Aïcha", last: "Mint Ahmed", phone: "+22236001122" });
  await insertRegistration(event.id, { first: "Omar", last: "Ba", phone: "+22246778899" });
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  await page.goto(`/fr/organizer/events/${event.id}/overview`);
  // On the event's day, the overview leads with check-in.
  await page.getByRole("link", { name: /Valider une présence/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Présences" })).toBeVisible();
  const counts = page.getByTestId("check-in-counts");
  await expect(counts).toContainText(/Présents\s*0\s*sur 2 inscrits/);

  // Search by phone, typed as people say it; one result, validated in one tap.
  await page.getByRole("searchbox", { name: "Nom ou téléphone" }).fill("36 00 11");
  await expect(page).toHaveURL(/q=36\+00\+11|q=36%2000%2011/);
  const row = page.getByTestId("check-in-candidate");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Aïcha Mint Ahmed");
  await row.getByRole("button", { name: "Valider" }).click();
  await expect(row).toContainText(/Présent · \d{2}:\d{2} · manuel/);
  await expect(counts).toContainText(/Présents\s*1\s*sur 2 inscrits/);

  // Undo within the window: back to not present.
  await row.getByRole("button", { name: "Annuler" }).click();
  await expect(row).toContainText("Validation annulée.");
  await expect(row.getByRole("button", { name: "Valider" })).toBeVisible();
  await expect(counts).toContainText(/Présents\s*0\s*sur 2 inscrits/);

  // A walk-in: registered and present at once.
  const form = page.getByTestId("walk-in-form");
  await form.getByLabel("Prénom").fill("Sidi");
  await form.getByLabel("Nom", { exact: true }).fill("Ould Cheikh");
  await form.getByLabel("Téléphone (facultatif)").fill("36 99 88 77");
  await form.getByRole("button", { name: "Inscrire et valider la présence" }).click();
  await expect(form).toContainText("Sidi Ould Cheikh est inscrit et présent.");
  await expect(counts).toContainText(/Présents\s*1\s*sur 3 inscrits/);
  await expect(counts).toContainText(/Sur place\s*1/);

  await page.getByRole("searchbox", { name: "Nom ou téléphone" }).fill("sidi");
  await expect(page).toHaveURL(/q=sidi/);
  await expect(page.getByTestId("check-in-candidate")).toContainText(
    /Présent · \d{2}:\d{2} · sur place/,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // Arabic, right to left, at 360 px.
  await page.goto(`/ar/organizer/events/${event.id}/check-in`);
  await expect(page.getByRole("heading", { level: 1, name: "الحضور" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
