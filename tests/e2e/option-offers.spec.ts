import { expect, type Page } from "@playwright/test";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { BASE_UI_FOCUS_GUARDS, expectNoAccessibilityViolations } from "./helpers/axe";
import { authenticate } from "./helpers/auth";
import { giveEventTo } from "./helpers/registrants";
import { completeProfile, seedRegistrationEvent } from "./helpers/registrations";
import { test } from "./helpers/security-fixture";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

const PHONE = { width: 360, height: 800 };

async function organizerWith(
  page: Page,
  locale: "fr" | "ar",
  event: Parameters<typeof seedRegistrationEvent>[0],
) {
  const seeded = await seedRegistrationEvent(event);
  const email = await authenticate(page, "user", locale);
  await completeProfile(email);
  await giveEventTo(seeded.id, email);
  return seeded;
}

async function fitsPhone(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
}

test("the QR option is offered on every screen of an event, and asked for where it is offered", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize(PHONE);
  const event = await organizerWith(page, "fr", { title: "Nuit des offres", startsInDays: 3 });
  const base = `/fr/organizer/events/${event.id}`;
  const offer = page.getByTestId("option-offer");
  for (const [path, context] of [
    ["/fr/organizer/events", "dashboard"],
    [`${base}/registrants`, "registrants"],
    [`${base}/report`, "report"],
    [`${base}/check-in`, "checkin"],
    [`${base}/overview`, "overview"],
  ] as const) {
    await page.goto(path);
    await expect(offer).toHaveAttribute("data-context", context);
    await expect(offer).toHaveAttribute("data-option", "qr_scan");
    await expect(offer.getByRole("button", { name: fr.myOptions.requestQr })).toBeVisible();
    await fitsPhone(page);
    await expectNoAccessibilityViolations(page);
  }

  // One tap, here, without leaving the overview: the custom card is what is left to offer.
  await offer.getByRole("button", { name: fr.myOptions.requestQr }).click();
  await expect(page.locator("[data-sonner-toast]")).toContainText(fr.options.request.done);
  await expect(offer).toHaveAttribute("data-option", "custom_card");
  await offer.getByRole("button", { name: fr.myOptions.requestCard }).click();
  await expect(offer).toHaveAttribute("data-stage", "pending");
  await expect(offer).toContainText(fr.optionOffer.pending.qr_scan);

  // Asked for: the door, the report and the events list stop offering it.
  for (const path of [`${base}/check-in`, `${base}/report`, "/fr/organizer/events"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(offer).toHaveCount(0);
  }
});

test("the first share of an event offers the QR option once, in a dialog", async ({ page }) => {
  await page.setViewportSize(PHONE);
  const event = await organizerWith(page, "fr", { title: "Nuit du partage" });
  await page.goto(`/fr/organizer/events/${event.id}/overview`);
  const dialog = page.getByTestId("offer-dialog");
  const share = page.getByRole("link", { name: fr.eventEditor.share.download });
  await share.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: fr.myOptions.requestQr })).toBeVisible();
  await expectNoAccessibilityViolations(page, { exclude: BASE_UI_FOCUS_GUARDS });
  await dialog.getByRole("button", { name: fr.optionOffer.dialog.later }).click();
  await expect(dialog).toBeHidden();

  // Declined once: neither another share nor a reload brings it back.
  await share.click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await share.click();
  await expect(dialog).toBeHidden();
});

test("a page of an option the event lacks leads to the options and says why, in Arabic", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  const event = await organizerWith(page, "ar", {
    title: "Nuit des agents",
    titleAr: "ليلة المنظمين",
  });
  await page.goto(`/ar/organizer/events/${event.id}/scan-agents`);
  await expect(page.getByTestId("arrival-notice")).toHaveText(ar.optionOffer.redirect.scanAgents);
  await page.goto(`/ar/organizer/events/${event.id}/card-template`);
  await expect(page.getByTestId("arrival-notice")).toHaveText(ar.optionOffer.redirect.cardTemplate);
  await fitsPhone(page);

  await page.goto(`/ar/organizer/events/${event.id}/overview`);
  await expect(page.getByTestId("option-offer")).toContainText(ar.optionOffer.qr.overview.title);
  await fitsPhone(page);
});
