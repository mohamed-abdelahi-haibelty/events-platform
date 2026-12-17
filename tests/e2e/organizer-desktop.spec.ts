import { expect, type Locator } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { giveEventTo } from "./helpers/registrants";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";
import fr from "../../src/messages/fr.json";

// The registrations are written straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({ viewport: { width: 1440, height: 900 } });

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
/** Elements share one horizontal centre line (within 2 px), like the cells of a row. */
async function expectCentred(...locators: Locator[]) {
  const centres = await Promise.all(
    locators.map(async (locator) => {
      const found = await box(locator);
      return found.y + found.height / 2;
    }),
  );
  for (const centre of centres) expect(Math.abs(centre - (centres[0] ?? 0))).toBeLessThanOrEqual(2);
}

const o = fr.eventOverview;

test("on a desktop screen the event dashboard and event pages follow the design", async ({
  page,
}) => {
  const event = await seedRegistrationEvent({ title: "Nuit du stand-up", capacity: 80 });
  await insertRegistration(event.id, { first: "Sara", last: "Harbi", phone: "+22236001122" });
  await insertRegistration(event.id, { first: "Omar", last: "Ba" });
  await insertRegistration(event.id, { first: "Nora", last: "Dosari" });
  await insertRegistration(event.id, { first: "Khalid", last: "Sy" }, "cancelled");
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  // Dashboard: no back button (the sidebar leads back), four key figures on one row.
  await page.goto(`/fr/organizer/events/${event.id}/overview`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Nuit du stand-up");
  await expect(page.getByRole("link", { name: o.back })).toBeHidden();
  const figures = page.getByRole("region", { name: o.subtitle });
  await expectOneRow(
    figures.getByText(o.stats.registered, { exact: true }),
    figures.getByText(o.stats.dDay, { exact: true }),
    figures.getByText(o.stats.cancelled, { exact: true }),
    figures.getByText(o.stats.places, { exact: true }),
  );
  await expect(figures).toContainText("+3 cette semaine");
  // French percentages use a narrow no-break space.
  await expect(figures).toContainText(/25\s%\sdes inscrits/);

  // Three header buttons on one row; before its day, the next step is sharing it.
  await expectOneRow(
    page.getByRole("link", { name: o.publicPage }),
    page.getByRole("button", { name: fr.registrants.export.button }),
    page.getByRole("link", { name: o.edit, exact: true }),
  );
  await expect(page.getByRole("region", { name: fr.eventEditor.share.title })).toBeVisible();

  // The day chart beside nothing (the event does not ask the birth date).
  const chart = page.getByRole("region", { name: o.byDay });
  await expect(chart.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("region", { name: o.byAge })).toHaveCount(0);

  // The latest registrations, newest first, confirmed only.
  const recent = page.getByRole("region", { name: o.recent.title });
  await expect(recent.getByRole("row")).toHaveCount(4);
  await expect(recent.getByRole("row").nth(1)).toContainText("Nora Dosari");
  await expect(recent.getByRole("row").nth(3)).toContainText("+22236001122");
  await expect(recent).not.toContainText("Khalid");
  // The QR option is offered above them: its pitch beside its points and one-tap button.
  const offer = page.getByRole("region", { name: fr.optionOffer.qr.overview.title });
  await expectSideBySide(offer.getByRole("heading", { level: 2 }), offer.getByRole("list"));
  await expect(offer.getByRole("button", { name: fr.myOptions.requestQr })).toBeVisible();
  await expect(offer.getByRole("link", { name: fr.optionOffer.details })).toHaveAttribute(
    "href",
    `/fr/organizer/events/${event.id}/options`,
  );
  // The sidebar leads to the event's pages: their phone list stays hidden.
  await expect(page.getByRole("navigation", { name: o.shortcuts.title })).toBeHidden();
  await expectNoAccessibilityViolations(page);

  // Registrants: sentence-case column headers and an initials avatar beside each name.
  await page.goto(`/fr/organizer/events/${event.id}/registrants`);
  await expect(page.getByRole("link", { name: fr.registrants.back })).toBeHidden();
  const header = page.getByRole("columnheader", { name: fr.registrants.columns.name });
  await expect(header).toHaveCSS("text-transform", "none");
  await expect(page.getByRole("cell", { name: /Sara Harbi/ })).toContainText("SH");
  await expectNoAccessibilityViolations(page);

  // Attendance: present (ink), rate (lime) and walk-ins on one row; search beside walk-in.
  await page.goto(`/fr/organizer/events/${event.id}/check-in`);
  const counts = page.getByTestId("check-in-counts");
  await expectOneRow(
    counts.getByText(fr.checkIn.stats.present, { exact: true }),
    counts.getByText(fr.checkIn.stats.rate, { exact: true }),
    counts.getByText(fr.checkIn.stats.walkIns, { exact: true }),
  );
  await expect(counts).toContainText(/0\s%/);
  await expectSideBySide(
    page.getByRole("region", { name: fr.checkIn.search.label }),
    page.getByRole("region", { name: fr.checkIn.walkIn.title }),
  );
  await expectNoAccessibilityViolations(page);

  // Options: the two option panels side by side, each with its one-tap request.
  await page.goto(`/fr/organizer/events/${event.id}/options`);
  await expectSideBySide(
    page.getByTestId("option-qr_scan"),
    page.getByTestId("option-custom_card"),
  );
  await expect(
    page.getByTestId("option-qr_scan").getByRole("button", { name: fr.options.request.cta }),
  ).toHaveCSS("height", "48px");
  await expectNoAccessibilityViolations(page);

  // My options: the columns stay inside a small laptop's screen, buttons included.
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/fr/organizer/options");
  await expectOneRow(page.getByTestId("cell-qr_scan"), page.getByTestId("cell-custom_card"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
  await expectNoAccessibilityViolations(page);
  await page.setViewportSize({ width: 1440, height: 900 });

  // Support: a former form link leads to the needs, two by two, with the event kept.
  await page.goto(`/fr/organizer/support/new?event=${event.id}`);
  await expect(page).toHaveURL(new RegExp(`/support\\?event=${event.id}$`));
  await expectSideBySide(
    page.getByTestId("need-communication"),
    page.getByTestId("need-organization"),
  );
  await expectNoAccessibilityViolations(page);
});

test("on a desktop screen my events are a table, created from the sidebar's one button", async ({
  page,
}) => {
  const event = await seedRegistrationEvent({ title: "Concert de rentrée" });
  await insertRegistration(event.id, { first: "Aïcha", last: "Mint Ahmed" });
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  await page.goto("/fr/organizer/events");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.navigation.myEvents);
  // One create button on the screen: the sidebar's, none repeated in the page header.
  await expect(
    page.getByRole("main").getByRole("link", { name: fr.organizerEvents.create }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: fr.organizerEvents.create })).toHaveCount(1);
  await expect(page.getByRole("main")).toContainText("1 événement");

  // One row: cover, title, date, status, follow-up and "Ouvrir", under the column titles.
  const row = page.getByRole("main").getByRole("link", { name: /Concert de rentrée/ });
  await expectCentred(
    row.getByText(/Concert de rentrée/),
    row.getByText(fr.organizerEvents.status.published, { exact: true }),
    row.getByText(/inscrit/),
    row.getByText(fr.organizerEvents.open, { exact: true }),
  );
  await expectOneRow(
    page.getByText(fr.organizerEvents.columns.date, { exact: true }),
    page.getByText(fr.organizerEvents.columns.status, { exact: true }),
  );
  await expectNoAccessibilityViolations(page);
});

test("on a desktop screen the scan agents list sits beside the invitation", async ({ page }) => {
  // Scan agents need the QR option.
  const event = await seedRegistrationEvent({ title: "Gala des agents", qrEnabled: true });
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  await page.goto(`/fr/organizer/events/${event.id}/scan-agents`);
  await expect(page.getByRole("link", { name: fr.scanner.backToOptions })).toBeHidden();
  await expectSideBySide(
    page.getByText(fr.scanner.noAgents.replace("{open}", fr.scanner.open)),
    page.getByRole("heading", { level: 2, name: fr.scanner.inviteTitle }).locator(".."),
  );
  await expectNoAccessibilityViolations(page);
});
