import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";

// The registration is written straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  // Entrance animations would otherwise be caught mid-fade by the contrast check.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

const box = async (locator: Locator) => {
  await expect(locator).toBeVisible();
  const found = await locator.boundingBox();
  if (!found) throw new Error("No layout box");
  return found;
};
/** Elements on one row start at the same height (within a pixel). */
async function expectOneRow(...locators: Locator[]) {
  const tops = await Promise.all(locators.map(async (locator) => (await box(locator)).y));
  for (const top of tops) expect(Math.abs(top - (tops[0] ?? 0))).toBeLessThanOrEqual(1);
}
const label = (page: Page, text: string) => page.locator("label", { hasText: text }).first();

test("on a desktop screen the account pages lay their tiles out as the design", async ({
  page,
}) => {
  const email = await authenticate(page);
  await completeProfile(email);
  const event = await seedRegistrationEvent({ title: "Soirée au bureau" });
  await insertRegistration(event.id, { first: "Aïcha", last: "Mint Ahmed" }, "confirmed", email);

  // My registrations: the next event on one line, then the cover beside the details,
  // with the card and cancel buttons on one row and the calendar in the corner.
  await page.goto("/fr/inscriptions");
  const next = page.getByRole("heading", { level: 2, name: /Soirée au bureau/ });
  expect((await box(next)).height).toBeLessThan(40);
  const mine = page.getByTestId("my-event").filter({ hasText: "Soirée au bureau" });
  await expectOneRow(
    mine.getByRole("link", { name: "Voir ma carte" }),
    mine.getByRole("button", { name: /^Annuler mon inscription à Soirée au bureau/ }),
  );
  const corner = await box(mine.getByRole("link", { name: "Ajouter au calendrier" }));
  const itemBox = await box(mine);
  expect(itemBox.x + itemBox.width - (corner.x + corner.width)).toBeLessThanOrEqual(12);
  await expectNoAccessibilityViolations(page);

  // Profile: the details tile, three fields per row, then email and session side by side.
  await page.goto("/fr/profil");
  await expect(page.getByRole("heading", { level: 2, name: "Informations" })).toBeVisible();
  await expect(page.getByText("Profil complet")).toBeVisible();
  await expectOneRow(
    label(page, fr.profile.firstName),
    label(page, fr.profile.lastName),
    label(page, fr.profile.birthDate),
  );
  await expectOneRow(
    label(page, fr.profile.phone),
    label(page, fr.profile.email),
    label(page, fr.profile.city),
  );
  // The email tile and the language switcher share the row below the details tile.
  const emailTitle = await box(page.getByRole("heading", { name: fr.profile.changeEmail }));
  const languages = await box(
    page.getByRole("main").getByRole("navigation", { name: fr.languageSwitcher.label }),
  );
  expect(languages.x).toBeGreaterThan(emailTitle.x + emailTitle.width);
  expect(languages.y).toBeLessThan(emailTitle.y + emailTitle.height);
  await expectNoAccessibilityViolations(page);

  // My data: download and deletion first, side by side.
  await page.goto("/fr/profil/donnees");
  await expectOneRow(
    page.getByRole("heading", { name: fr.privacy.download.title }),
    page.getByRole("heading", { name: fr.privacy.delete.title }),
  );
  await expectNoAccessibilityViolations(page);

  // Notification settings: this device and the switches, beside quiet hours.
  await page.goto("/fr/profil/notifications");
  await expectOneRow(
    page.getByTestId("device-status"),
    page.getByRole("region", { name: fr.notifications.settings.quietHours }),
  );
  await expectNoAccessibilityViolations(page);

  // Arabic mirrors the rows: the first name sits on the start (right) side.
  await page.goto("/ar/profile");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const first = await box(label(page, ar.profile.firstName));
  const last = await box(label(page, ar.profile.lastName));
  expect(Math.abs(first.y - last.y)).toBeLessThanOrEqual(1);
  expect(first.x).toBeGreaterThan(last.x);
  await expectNoAccessibilityViolations(page);
});

for (const [path, messages] of [
  ["/fr/hors-connexion", fr],
  ["/ar/offline", ar],
] as const) {
  test(`on a desktop screen the offline page sets its message beside the mascot (${path})`, async ({
    page,
  }) => {
    await page.goto(path);
    const message = page.getByRole("heading", { level: 1, name: messages.pwa.offline.title });
    const retry = page.getByRole("link", { name: messages.pwa.offline.retry });
    await expect(
      page.getByText(messages.offline.title, { exact: true }).filter({ visible: true }),
    ).toBeVisible();
    // The actions sit in the message tile, above the list of what works offline.
    const retryBox = await box(retry);
    const listBox = await box(page.getByText(messages.pwa.offline.visited));
    expect(retryBox.y).toBeLessThan(listBox.y);
    expect((await box(message)).y).toBeLessThan(retryBox.y);
    await expectNoAccessibilityViolations(page);
  });
}
