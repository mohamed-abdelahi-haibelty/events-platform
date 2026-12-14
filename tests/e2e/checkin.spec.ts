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

test("the organizer works the door: validate, undo, Enter, namesakes and a walk-in", async ({
  page,
}) => {
  // The event is on today.
  const event = await seedRegistrationEvent({ title: "Soirée des écoles", startsInDays: 0 });
  await insertRegistration(event.id, { first: "Aïcha", last: "Mint Ahmed", phone: "+22236001122" });
  await insertRegistration(event.id, { first: "Aicha", last: "Mint Ahmed" });
  await insertRegistration(event.id, { first: "Omar", last: "Ba", phone: "+22246778899" });
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  await page.goto(`/fr/organizer/events/${event.id}/overview`);
  // On the event's day, the overview leads with check-in.
  await page.getByRole("link", { name: /Valider une présence/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Présences" })).toBeVisible();
  await expect(page.getByText("En direct")).toBeVisible();
  // Phones: the counts in one line above the search.
  const counts = page.getByTestId("check-in-counts-bar");
  await expect(counts).toBeVisible();
  await expect(counts).toContainText(/Présents\s*0\s*sur 3 inscrits/);
  const search = page.getByRole("searchbox", { name: "Nom ou téléphone" });
  const recent = page.getByTestId("check-in-recent");

  // Namesakes are flagged, and a second detail tells them apart.
  await search.fill("mint");
  await expect(page).toHaveURL(/q=mint/);
  const rows = page.getByTestId("check-in-candidate");
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) {
    await expect(row).toContainText("Même nom");
    await expect(row).toContainText(/Inscrit le /);
  }

  // Search by phone, typed as people say it; one result, validated in one tap. The
  // person moves above the search, which empties for the next one.
  await search.fill("36 00 11");
  await expect(page).toHaveURL(/q=36\+00\+11|q=36%2000%2011/);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Aïcha Mint Ahmed");
  await rows.getByRole("button", { name: "Valider" }).click();
  await expect(recent).toContainText("Aïcha Mint Ahmed");
  await expect(recent).toContainText(/Présent · \d{2}:\d{2} · manuel/);
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(rows).toHaveCount(0);
  await expect(counts).toContainText(/Présents\s*1\s*sur 3 inscrits/);

  // Undo within the window, counted down on the button.
  await expect(recent.getByRole("button", { name: "Annuler" })).toContainText(/Annuler · \d+ s/);
  await recent.getByRole("button", { name: "Annuler" }).click();
  await expect(recent).toContainText("Validation annulée : Aïcha Mint Ahmed.");
  await expect(counts).toContainText(/Présents\s*0\s*sur 3 inscrits/);

  // A single result: Enter validates it.
  await search.fill("omar");
  await expect(page).toHaveURL(/q=omar/);
  await expect(rows).toHaveCount(1);
  await search.press("Enter");
  await expect(recent).toContainText("Omar Ba");
  await expect(search).toHaveValue("");
  await expect(counts).toContainText(/Présents\s*1\s*sur 3 inscrits/);

  // Nobody found: the walk-in form takes the typed name.
  await search.fill("Sidi Ould Cheikh");
  await expect(page.getByText("Personne ne correspond à « Sidi Ould Cheikh ».")).toBeVisible();
  await page.getByRole("button", { name: "Inscrire sur place" }).click();
  const form = page.getByTestId("walk-in-form");
  await expect(form.getByLabel("Prénom")).toHaveValue("Sidi");
  await expect(form.getByLabel("Nom", { exact: true })).toHaveValue("Ould Cheikh");
  await expect(form.getByLabel("Téléphone (facultatif)")).toBeFocused();
  await form.getByLabel("Téléphone (facultatif)").fill("36 99 88 77");
  await form.getByRole("button", { name: "Inscrire et valider la présence" }).click();
  await expect(form).toContainText("Sidi Ould Cheikh est inscrit et présent.");
  await expect(counts).toContainText(/Présents\s*2\s*sur 4 inscrits/);
  await expect(counts).toContainText(/Sur place\s*1/);

  await search.fill("sidi");
  await expect(page).toHaveURL(/q=sidi/);
  await expect(rows).toContainText(/Présent · \d{2}:\d{2} · sur place/);
  await expect(rows).toContainText(/Inscrit sur place le /);
  await expect(rows.getByRole("button", { name: "Retirer…" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // Arabic, right to left, at 360 px.
  await page.goto(`/ar/organizer/events/${event.id}/check-in`);
  await expect(page.getByRole("heading", { level: 1, name: "الحضور" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
