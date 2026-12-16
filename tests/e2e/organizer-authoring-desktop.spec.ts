import { expect, type Locator } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { completeProfile as completeOrganizerProfile, seedOrganizer } from "./helpers/organizer";
import { giveEventTo } from "./helpers/registrants";
import { completeProfile, seedRegistrationEvent } from "./helpers/registrations";
import fr from "../../src/messages/fr.json";

// The events and organizers are written straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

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
/** `start` sits before `end` in the reading direction, side by side (rows overlap). */
async function expectSideBySide(start: Locator, end: Locator) {
  const [a, b] = await Promise.all([box(start), box(end)]);
  expect(a.x + a.width).toBeLessThanOrEqual(b.x);
  expect(a.y).toBeLessThan(b.y + b.height);
  expect(b.y).toBeLessThan(a.y + a.height);
}

const e = fr.eventEditor;

test("on a desktop screen the event form and the card design follow the design", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const event = await seedRegistrationEvent({
    title: "Atelier d’écriture",
    customCardEnabled: true,
  });
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  // A step of the form beside the column with the status banner and the share panel;
  // the sidebar leads back, so the back button is gone.
  await page.goto(`/fr/organizer/events/${event.id}?step=registration`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Atelier d’écriture");
  await expect(page.getByRole("link", { name: e.backToList })).toBeHidden();
  // The side column: the steps listed down it, then the banner and the share panel.
  const stepsNav = page.getByRole("navigation", { name: e.stepsLabel });
  await expectSideBySide(
    page.getByRole("heading", { name: e.registration.sectionTitle }),
    stepsNav,
  );
  const [nav, banner, share] = await Promise.all([
    box(stepsNav),
    box(page.getByText(e.banner.published)),
    box(page.getByRole("heading", { name: e.share.title })),
  ]);
  expect(nav.y + nav.height).toBeLessThanOrEqual(banner.y);
  expect(Math.abs(nav.x - share.x)).toBeLessThanOrEqual(32);
  const stepItems = stepsNav.getByRole("listitem");
  await expect(stepItems).toHaveCount(5);
  // One step per line.
  const [first, second] = await Promise.all([box(stepItems.nth(0)), box(stepItems.nth(1))]);
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
  await expectSideBySide(
    page.getByRole("heading", { level: 1 }),
    page.getByRole("link", { name: e.overview }),
  );
  await expectNoAccessibilityViolations(page);

  // A new event: the form beside the steps ahead, the free-publication note under them.
  await page.goto("/fr/organizer/events/new");
  const ahead = page.getByRole("list", { name: e.stepsLabel });
  await expectSideBySide(
    page.getByText(e.basics.title, { exact: true }),
    page.getByRole("heading", { name: e.stepsLabel, exact: true }),
  );
  await expect(ahead.getByRole("listitem")).toHaveCount(5);
  const [list, note] = await Promise.all([box(ahead), box(page.getByText(e.freeNote))]);
  expect(list.y + list.height).toBeLessThanOrEqual(note.y);
  expect(Math.abs(list.x - note.x)).toBeLessThanOrEqual(32);
  await expectNoAccessibilityViolations(page);

  // The custom card: the five steps on one row, the visual beside the preview.
  await page.goto(`/fr/organizer/events/${event.id}/card`);
  await expect(page.getByRole("link", { name: fr.cardArtwork.back })).toBeHidden();
  const steps = page.getByTestId("card-steps").getByRole("listitem");
  await expect(steps).toHaveCount(5);
  await expectOneRow(...[0, 1, 2, 3, 4].map((index) => steps.nth(index)));
  await expect(steps.first()).toHaveAttribute("aria-current", "step");
  await expectSideBySide(
    page.getByRole("heading", { name: fr.cardArtwork.file.title }),
    page.getByRole("heading", { name: fr.cardArtwork.preview.title, exact: true }),
  );
  await expectNoAccessibilityViolations(page);
});

test("on a desktop screen the organizer application shows its steps", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const email = await authenticate(page);
  await completeOrganizerProfile(email);

  // The application form: the three steps beside the form, the second one current.
  await page.goto("/fr/become-organizer");
  const steps = page.getByRole("list", { name: fr.organizerApplication.steps.label });
  await expect(steps.getByRole("listitem")).toHaveText([
    /Votre compte/,
    /Votre organisation/,
    /Vérification par notre équipe/,
  ]);
  await expect(steps.locator("[aria-current=step]")).toContainText("Votre organisation");
  // In the start column under the pitch, the form in the other column.
  const [list, form] = await Promise.all([
    box(steps),
    box(page.getByRole("heading", { name: "Votre organisation" })),
  ]);
  expect(list.x + list.width).toBeLessThanOrEqual(form.x);
  await expectNoAccessibilityViolations(page);

  // Once sent: the three stages as tiles on one row.
  await seedOrganizer(email, "pending");
  await page.goto("/fr/profile/organizer");
  const pending = fr.organizerStatus.pending;
  await expect(page.getByRole("heading", { name: pending.title })).toBeVisible();
  await expectOneRow(
    page.getByText(pending.received, { exact: true }),
    page.getByText(pending.review, { exact: true }),
    page.getByText(pending.active, { exact: true }),
  );
  await expectNoAccessibilityViolations(page);
});
