import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { completeAddedEvent, readSlug, seedAddedEvent, seedClaim } from "./helpers/claims";
import { chooseDate, chooseTime } from "./helpers/fields";
import { completeProfile, seedOrganizer } from "./helpers/organizer";

// The fixtures are written to the local browser-test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

const SCREENS = "/tmp/hec-seeded-screens";
const s = fr.seededEvents;
const c = fr.claims;
const e = fr.eventEditor;

function isoDay(offsetDays: number) {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
async function shot(page: Page, name: string) {
  if (test.info().project.name === "mobile-chromium")
    await page.screenshot({ path: `${SCREENS}/${name}.png`, fullPage: true });
}
async function setDateTime(page: Page, legend: string, date: string | null, time: string) {
  const group = page.getByRole("group", { name: legend, exact: true });
  if (date) await chooseDate(page, group.getByRole("button"), date);
  await chooseTime(page, group, time);
}
async function check(page: Page, name: string) {
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, name);
}

test("journey: an administrator adds an event that links to its website; its organizer claims it and takes it over", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await mkdir(SCREENS, { recursive: true });
  const title = `Rashed Al Majid ${randomUUID().slice(0, 6)}`;

  // Admin → Added events → Add an event, with its source and its unregistered organizer.
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page, "admin", "fr");
  await page.goto("/fr/admin");
  // On a phone the console's sections sit in the "Sections" menu.
  await page.getByRole("button", { name: fr.adminSidebar.sections }).click();
  await page
    .getByRole("navigation", { name: fr.navigation.adminLabel })
    .getByRole("link", { name: fr.adminSidebar.events })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(s.list.title);
  await check(page, "fr-admin-list");
  await page.getByRole("link", { name: s.list.add }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(s.new.title);
  await page.getByLabel(e.basics.title).fill(title);
  await setDateTime(page, e.schedule.when, isoDay(20), "20:00");
  await setDateTime(page, e.schedule.endTime, null, "23:00");
  await page
    .getByLabel(s.source.sourceLabel, { exact: true })
    .fill("Affiche officielle (Instagram)");
  await page.getByLabel(s.source.sourceUrl).fill("https://poster.example.org");
  await page.getByLabel(s.source.organizerName).fill("Riyadh Season");
  await check(page, "fr-admin-new");
  await page.getByRole("button", { name: e.start }).click();
  await expect(page).toHaveURL(/\/fr\/admin\/events\/[0-9a-f-]{36}\?step=basics/);
  const eventId = /events\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? "";
  await expect(page.getByText(s.editor.draftBanner)).toBeVisible();

  // Everything is on one page: what is missing is marked on its field and listed with a
  // link, and one bar saves the sections and the team's cards together.
  await expect(page.getByText(e.fieldMissing).first()).toBeVisible();
  const bar = page.getByRole("button", { name: e.saveChanges });
  await page
    .getByRole("textbox", { name: e.basics.summary })
    .fill("Une soirée de chant au théâtre.");
  await page
    .getByRole("textbox", { name: s.source.sourceUrl })
    .fill("https://poster.example.org/affiche");
  await expect(page.getByText(e.save.unsaved)).toBeVisible();
  await bar.click();
  await expect(page.getByText(e.save.saved)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: e.basics.summary })).toHaveValue(
    "Une soirée de chant au théâtre.",
  );
  await expect(page.getByRole("textbox", { name: s.source.sourceUrl })).toHaveValue(
    "https://poster.example.org/affiche",
  );

  // The rest of the fields are the organizer editor's (tested there).
  await completeAddedEvent(eventId);
  await page.goto(`/fr/admin/events/${eventId}?step=review`);
  await expect(page.getByLabel(s.source.sourceLabel, { exact: true })).toHaveValue(
    "Affiche officielle (Instagram)",
  );
  // The main button: "Visit the website" needs its address.
  await page.getByRole("radio", { name: new RegExp(s.button.modes.external_link) }).check();
  await bar.click();
  await expect(page.getByText(fr.validation.required)).toBeVisible();
  await page.getByLabel(s.button.ctaUrl).fill("https://tickets.example.org");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.getByText(e.save.saved)).toBeVisible();
  // The page refreshes after saving; audit once the bar is usable again.
  await expect(bar).toBeEnabled();
  await check(page, "fr-admin-review");
  await expect(page.getByRole("list", { name: fr.admin.eventReview.history })).toContainText(
    fr.auditLog.actions.event.button_changed,
  );
  await page.goto(`/ar/admin/events/${eventId}?step=review`);
  await expect(page.getByRole("list", { name: ar.admin.eventReview.history })).toContainText(
    ar.auditLog.actions.event.button_changed,
  );
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await noOverflow(page);
  await shot(page, "ar-admin-event-history");
  await page.goto(`/fr/admin/events/${eventId}?step=review`);
  await page.getByRole("button", { name: s.publish.button }).click();
  await expect(page.getByText(s.editor.publishedBanner)).toBeVisible();
  const slug = await readSlug(eventId);

  // The public page states the source, shows "visit the website" and offers the claim.
  const visitorContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const visitor = await visitorContext.newPage();
  await visitor.goto(`/fr/evenements/${slug}`);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(visitor.getByText(/Affiche officielle \(Instagram\)/).first()).toBeVisible();
  await expect(
    visitor.getByRole("link", { name: fr.eventPage.cta.external }).first(),
  ).toHaveAttribute("href", "https://tickets.example.org");
  await expect(visitor.getByRole("link", { name: fr.eventPage.claim.link })).toBeVisible();
  await check(visitor, "fr-public-added");

  // The organizer claims it from the public page.
  const organizerContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const organizer = await organizerContext.newPage();
  const organizerEmail = await authenticate(organizer, "user", "fr");
  await completeProfile(organizerEmail);
  await seedOrganizer(organizerEmail, "approved", { name: "Riyadh Stage Co." });
  await organizer.goto(`/fr/evenements/${slug}`);
  await organizer.getByRole("link", { name: fr.eventPage.claim.link }).click();
  await expect(organizer.getByRole("heading", { level: 1 })).toHaveText(c.page.title);
  await expect(organizer.getByText(/Riyadh Stage Co\./)).toBeVisible();
  await organizer.getByLabel(c.page.message).fill("Nous produisons cette soirée au théâtre.");
  await check(organizer, "fr-claim-form");
  await organizer.getByRole("button", { name: c.page.submit }).click();
  await expect(organizer.getByText(c.page.pendingTitle)).toBeVisible();
  await check(organizer, "fr-claim-pending");

  // The administrator finds it in the claims tab and transfers the event.
  await page.goto("/fr/admin/events?tab=pending");
  await page.getByRole("link", { name: title }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.review.title);
  await expect(page.getByText("Nous produisons cette soirée au théâtre.")).toBeVisible();
  await check(page, "fr-admin-claim");
  await page.getByRole("button", { name: c.review.approve }).click();
  await expect(page.locator('main [data-status="approved"]').first()).toHaveText(
    c.review.statuses.approved,
  );

  // The organizer now manages it like an event they created.
  await organizer.goto("/fr/organizer/events");
  await organizer.getByRole("link", { name: new RegExp(title) }).click();
  await expect(organizer.getByRole("heading", { level: 1 })).toHaveText(title);
  await organizer.getByRole("link", { name: fr.eventOverview.edit, exact: true }).click();
  await expect(organizer.getByText(e.banner.published)).toBeVisible();
  await check(organizer, "fr-organizer-claimed");

  // The public page now names the organizer and no longer offers a claim.
  await visitor.reload();
  await expect(visitor.getByText(fr.eventPage.organizedBy)).toBeVisible();
  await expect(visitor.getByRole("link", { name: fr.eventPage.claim.link })).toHaveCount(0);
  await Promise.all([visitorContext.close(), organizerContext.close()]);
});

test("Arabic, right to left at 360 px: the claim page without an organizer account, the list and a claim review", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await mkdir(SCREENS, { recursive: true });
  const event = await seedAddedEvent(`Soiree au theatre ${randomUUID().slice(0, 6)}`);

  // Someone without an organizer account is sent to apply first, then back to the claim.
  const personContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const person = await personContext.newPage();
  const personEmail = await authenticate(person, "user", "ar");
  await completeProfile(personEmail);
  await person.goto(`/ar/claim?event=${event.slug}`);
  await expect(person.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(person.getByText(ar.claims.page.applyTitle)).toBeVisible();
  await expect(person.getByRole("link", { name: ar.claims.page.applyAction })).toHaveAttribute(
    "href",
    new RegExp(`claim=${event.slug}`),
  );
  await check(person, "ar-claim-apply");

  const claimantContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const claimant = await claimantContext.newPage();
  const claimantEmail = await authenticate(claimant, "user", "ar");
  await completeProfile(claimantEmail);
  await seedOrganizer(claimantEmail, "approved");
  const claimId = await seedClaim(claimantEmail, event.id);

  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page, "admin", "ar");
  await page.goto("/ar/admin/events");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ar.seededEvents.list.title);
  await check(page, "ar-admin-list");
  await page.goto(`/ar/admin/claims/${claimId}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ar.claims.review.title);
  // Refusing needs a reason.
  await page.getByRole("button", { name: ar.claims.review.reject }).click();
  await expect(page.getByText(ar.validation.required)).toBeVisible();
  await check(page, "ar-admin-claim");
  await Promise.all([personContext.close(), claimantContext.close()]);
});
