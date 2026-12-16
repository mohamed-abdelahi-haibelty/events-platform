import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { closePushOffer } from "./helpers/push";
import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import {
  addEnglishTitle,
  completeProfile,
  seedOrganizer,
  seedSubmittedEvent,
} from "./helpers/organizer";

// The fixtures are written to the local browser-test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

const SCREENS = "/tmp/hec-moderation-screens";
const m = fr.admin.moderation;
const r = fr.admin.eventReview;

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
async function shot(page: Page, name: string) {
  if (test.info().project.name === "mobile-chromium")
    await page.screenshot({ path: `${SCREENS}/${name}.png`, fullPage: true });
}
async function openReview(page: Page, title: string) {
  await page.goto("/fr/admin/moderation");
  await page.getByLabel(m.searchLabel).fill(title);
  await page.getByRole("button", { name: m.searchSubmit }).click();
  await expect(page).toHaveURL(/q=/);
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(title);
}

test("journey: an administrator publishes a submitted event; it is public at once and the organizer can share it", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  await mkdir(SCREENS, { recursive: true });
  const title = `Soirée Stand-up ${randomUUID().slice(0, 6)}`;

  const organizerContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const organizer = await organizerContext.newPage();
  const organizerEmail = await authenticate(organizer, "user", "fr");
  await completeProfile(organizerEmail);
  await seedOrganizer(organizerEmail, "approved");
  const event = await seedSubmittedEvent(organizerEmail, title);

  // Not public while it waits for review.
  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  await visitor.goto("/fr/evenements");
  await expect(visitor.getByRole("link", { name: new RegExp(title) })).toHaveCount(0);

  // The administrator reaches the queue from the console.
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page, "admin", "fr");
  await page.goto("/fr/admin");
  // On a phone the console's sections sit in the "Sections" menu.
  await page.getByRole("button", { name: fr.adminSidebar.sections }).click();
  await page
    .getByRole("navigation", { name: fr.navigation.adminLabel })
    .getByRole("link", { name: fr.navigation.moderation })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(m.title);
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-queue");

  // The review: checks with the note that quality is not judged, the preview.
  await openReview(page, title);
  await expect(page.getByText(r.checksHint)).toBeVisible();
  await expect(page.getByRole("region", { name: r.preview })).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "fr-review");
  // Nothing is published before the three checks are ticked.
  await page.getByRole("button", { name: r.publish, exact: true }).click();
  await expect(page.getByText(fr.validation.mustCheck).first()).toBeVisible();
  for (const label of [r.checkOrganizer, r.checkDate, r.checkVenue])
    await page.getByRole("checkbox", { name: new RegExp(label) }).check();
  await page.getByRole("button", { name: r.publish, exact: true }).click();
  await expect(page.getByText(r.done)).toBeVisible();
  await expect(page.locator('main [data-status="published"]').first()).toHaveText(
    fr.organizerEvents.status.published,
  );
  await shot(page, "fr-review-published");

  // Public at once, without a redeploy: the calendar and the event page.
  await visitor.goto("/fr/evenements");
  await expect(visitor.getByRole("link", { name: new RegExp(title) }).first()).toBeVisible();
  await visitor.goto(`/en/events/${event.slug}`);
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(title);
  // The second request is served from the cache: a change made behind its back is not seen.
  await addEnglishTitle(event.id, `${title} (changed in the database)`);
  await visitor.reload();
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(title);

  // The organizer sees "Published" and the share panel with the printable QR code.
  await organizer.goto("/fr/organizer/events");
  await expect(organizer.getByRole("link", { name: new RegExp(title) })).toContainText(
    fr.organizerEvents.status.published,
  );
  // The event opens on its overview; the editor holds the share panel with its QR code.
  await organizer.getByRole("link", { name: new RegExp(title) }).click();
  await organizer.getByRole("link", { name: fr.eventOverview.edit, exact: true }).click();
  await closePushOffer(organizer);
  const share = organizer.getByRole("region", { name: fr.eventEditor.share.title });
  await expect(share.getByRole("img", { name: fr.eventEditor.share.qrLabel })).toBeVisible();
  await expect(share.getByLabel(fr.eventEditor.share.link)).toHaveValue(
    new RegExp(`/fr/evenements/${event.slug}\\?utm_source=copy$`),
  );
  await expect(share.getByRole("link", { name: fr.eventEditor.share.whatsapp })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\//,
  );
  await expect(share.getByRole("link", { name: fr.eventEditor.share.download })).toHaveAttribute(
    "download",
    `qr-${event.slug}.svg`,
  );
  await expectNoAccessibilityViolations(organizer);
  await noOverflow(organizer);
  await shot(organizer, "fr-organizer-share");

  // Arabic, right to left at 360 px: the published tab and the organizer's share panel.
  await page.goto("/ar/admin/moderation?tab=published");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ar.admin.moderation.title);
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "ar-queue-published");
  await organizer.goto(`/ar/organizer/events/${event.id}`);
  await expect(organizer.getByRole("region", { name: ar.eventEditor.share.title })).toBeVisible();
  await expectNoAccessibilityViolations(organizer);
  await noOverflow(organizer);
  await shot(organizer, "ar-organizer-share");
  await Promise.all([organizerContext.close(), visitorContext.close()]);
});

test("a returned event shows the reason to the organizer, who can correct and resubmit it", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await mkdir(SCREENS, { recursive: true });
  const title = `Prison Island ${randomUUID().slice(0, 6)}`;
  const reason = "L'adresse du lieu est introuvable, merci de la préciser.";

  const organizerContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const organizer = await organizerContext.newPage();
  const organizerEmail = await authenticate(organizer, "user", "ar");
  await completeProfile(organizerEmail);
  await seedOrganizer(organizerEmail, "approved");
  const event = await seedSubmittedEvent(organizerEmail, title);

  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page, "admin", "fr");
  await openReview(page, title);
  // Returning opens a confirmation step that names the consequence and needs a reason.
  await page.getByRole("button", { name: r.return }).click();
  await expect(page.getByText(r.confirmStep.return.consequence)).toBeVisible();
  await page.getByRole("button", { name: r.return }).click();
  await expect(page.getByText(r.reasonMissing)).toBeVisible();
  await page.getByLabel(r.decisionReason).fill(reason);
  await page.getByRole("button", { name: r.return }).click();
  // No decision remains on a returned event: the page shows its status and the reason.
  await expect(page.locator('main [data-status="rejected"]').first()).toHaveText(
    fr.organizerEvents.status.rejected,
  );
  await expect(page.getByText(r.noDecision)).toBeVisible();
  await expect(page.getByText(reason).first()).toBeVisible();

  // The Arabic review of the same event, now returned, renders right to left.
  await page.goto(`/ar/admin/moderation/${event.id}`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await shot(page, "ar-review-returned");

  // The organizer (Arabic) sees the reason in the list and the editor, and can resubmit.
  await organizer.goto("/ar/organizer/events");
  await expect(organizer.getByRole("link", { name: new RegExp(title) })).toContainText(reason);
  await expectNoAccessibilityViolations(organizer);
  await noOverflow(organizer);
  await shot(organizer, "ar-organizer-returned");
  await organizer.goto(`/ar/organizer/events/${event.id}?step=review`);
  await expect(organizer.getByText(reason)).toBeVisible();
  await organizer.getByRole("button", { name: ar.eventEditor.submit }).click();
  await expect(organizer.getByText(ar.eventEditor.banner.submitted)).toBeVisible();
  await organizerContext.close();
});
