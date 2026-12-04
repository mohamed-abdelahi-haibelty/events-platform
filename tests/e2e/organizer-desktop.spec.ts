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

  // The day chart beside nothing (the event does not ask the birth date), then the four
  // action tiles on one row.
  const chart = page.getByRole("region", { name: o.byDay });
  await expect(chart.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("region", { name: o.byAge })).toHaveCount(0);
  const main = page.getByRole("main");
  const actions = [o.actions.export, o.actions.checkIn, o.actions.scanAgents, o.actions.support];
  await expectOneRow(
    ...actions.map((name) => main.getByRole("link", { name: new RegExp(`^${name}`) })),
  );
  await expect(main.getByRole("link", { name: new RegExp(`^${o.actions.scanAgents}`) })).toHaveText(
    new RegExp(o.actions.scanAgentsHint),
  );

  // Scan agents need the QR option: the tile leads to the options until it is active.
  await expect(
    main.getByRole("link", { name: new RegExp(`^${o.actions.scanAgents}`) }),
  ).toHaveAttribute("href", `/fr/organizer/events/${event.id}/options`);

  // The latest registrations, newest first, confirmed only, beside the QR offer.
  const recent = page.getByRole("region", { name: o.recent.title });
  await expect(recent.getByRole("row")).toHaveCount(4);
  await expect(recent.getByRole("row").nth(1)).toContainText("Nora Dosari");
  await expect(recent.getByRole("row").nth(3)).toContainText("+22236001122");
  await expect(recent).not.toContainText("Khalid");
  const offer = page.getByRole("region", { name: o.qr.title });
  await expectSideBySide(recent, offer);
  await expect(offer.getByRole("link", { name: o.qr.cta })).toHaveAttribute(
    "href",
    `/fr/organizer/events/${event.id}/options`,
  );
  // Shortcuts that neither the tiles nor the sidebar offer stay below.
  const shortcuts = page.getByRole("region", { name: o.shortcuts.title });
  await expect(shortcuts.getByRole("link", { name: new RegExp(o.shortcuts.report) })).toBeVisible();
  await expect(
    shortcuts.getByRole("link", { name: new RegExp(o.shortcuts.registrants) }),
  ).toBeHidden();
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

  // Options: the plan on one line, then the two option tiles side by side.
  await page.goto(`/fr/organizer/events/${event.id}/options`);
  await expect(page.getByTestId("current-plan")).toContainText(fr.options.plan.freeNote);
  await expectSideBySide(
    page.getByTestId("option-qr_scan"),
    page.getByTestId("option-custom_card"),
  );
  await expect(page.getByRole("button", { name: fr.options.request.submit }).first()).toHaveCSS(
    "height",
    "44px",
  );
  await expectNoAccessibilityViolations(page);

  // Support: the form beside the agency tile and the latest requests.
  await page.goto(`/fr/organizer/support/new?event=${event.id}`);
  await expectSideBySide(
    page.getByRole("button", { name: fr.support.form.submit }).locator("xpath=ancestor::form"),
    page.getByRole("region", { name: fr.support.cta.title }),
  );
  await expect(page.getByRole("region", { name: fr.support.list.heading })).toContainText(
    fr.support.list.empty,
  );
  await expectNoAccessibilityViolations(page);
});

test("on a desktop screen my events are a table with the create button in the header", async ({
  page,
}) => {
  const event = await seedRegistrationEvent({ title: "Concert de rentrée" });
  await insertRegistration(event.id, { first: "Aïcha", last: "Mint Ahmed" });
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  await page.goto("/fr/organizer/events");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.navigation.myEvents);
  const create = page.getByRole("main").getByRole("link", { name: fr.organizerEvents.create });
  await expect(create).toHaveCount(1);
  await expectSideBySide(page.getByRole("heading", { level: 1 }), create);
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
    page.getByText(fr.scanner.noAgents),
    page.getByRole("heading", { level: 2, name: fr.scanner.inviteTitle }).locator(".."),
  );
  await expectNoAccessibilityViolations(page);
});
