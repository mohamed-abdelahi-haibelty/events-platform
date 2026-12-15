import { mkdir } from "node:fs/promises";

import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { BASE_UI_FOCUS_GUARDS, expectNoAccessibilityViolations } from "./helpers/axe";
import { closeRegistrationOffers } from "./helpers/push";
import {
  cancelEvent,
  completeProfile,
  countConfirmed,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({ viewport: { width: 360, height: 800 } });

const SCREENS = "/tmp/hec-my-events-screens";
const card = (page: Page) => page.getByTestId("registration-card");
const item = (page: Page, title: string) => page.getByTestId("my-event").filter({ hasText: title });

async function registerThroughTheForm(page: Page, slug: string) {
  await page.goto(`/fr/evenements/${slug}/inscription`);
  await page.locator("[data-consent]").getByRole("checkbox").click();
  await page.getByRole("button", { name: "S’inscrire" }).click();
  await closeRegistrationOffers(page);
  // The confirmation links to the list until the refreshed page brings the card's address.
  const cardLink = page.getByRole("link", { name: "Voir ma carte" });
  await expect(cardLink).toHaveAttribute("href", /\/fr\/carte\//);
  await cardLink.click();
  await expect(page).toHaveURL(/\/fr\/carte\/[A-Za-z0-9_-]{22}$/);
  // WebKit changes the URL before the card page has loaded: wait for the card itself.
  await expect(page.getByTestId("registration-card")).toBeVisible();
  return new URL(page.url()).pathname;
}

test("cancel from My events → the place is released → the card is cancelled → register again", async ({
  page,
}, testInfo) => {
  // One place only: registering again proves the place came back at once.
  const event = await seedRegistrationEvent({
    title: "Atelier photo",
    capacity: 1,
    qrEnabled: true,
  });
  await completeProfile(await authenticate(page));
  const firstCard = await registerThroughTheForm(page, event.slug);
  expect(await countConfirmed(event.id)).toBe(1);

  await page.goto("/fr/inscriptions");
  await expect(page.getByTestId("next-event")).toContainText("Atelier photo");
  await expect(page.getByRole("link", { name: /À venir · 1/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const mine = item(page, "Atelier photo");
  // The title opens the event; the page's strong button is the next event's card.
  await expect(mine.getByRole("heading").getByRole("link")).toHaveAttribute(
    "href",
    `/fr/evenements/${event.slug}`,
  );
  await expect(
    page.getByTestId("next-event").getByRole("link", { name: "Voir ma carte" }),
  ).toBeVisible();
  await expect(mine.getByRole("link", { name: "Agenda" })).toBeVisible();
  await expect(mine).toContainText("Confirmée");
  if (testInfo.project.name === "mobile-chromium") {
    await mkdir(SCREENS, { recursive: true });
    await page.screenshot({ path: `${SCREENS}/fr-list-360.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: `${SCREENS}/fr-list-1280.png`, fullPage: true });
    await page.setViewportSize({ width: 360, height: 800 });
  }
  await mine.getByRole("button", { name: /^Annuler mon inscription à Atelier photo/ }).click();
  const sheet = page.getByRole("dialog", { name: "Annuler votre inscription ?" });
  await expect(sheet).toContainText("Votre place sera libérée pour quelqu’un d’autre.");
  await expect(sheet).toContainText("Votre carte et son code QR ne fonctionneront plus.");
  if (testInfo.project.name === "mobile-chromium") {
    await mkdir(SCREENS, { recursive: true });
    await page.screenshot({ path: `${SCREENS}/fr-cancel-sheet.png` });
  }
  await sheet.getByRole("button", { name: "Oui, annuler mon inscription" }).click();
  const done = page.getByTestId("cancel-done");
  await expect(done).toContainText("Inscription annulée");
  await expect.poll(() => countConfirmed(event.id)).toBe(0);
  await expect(done.getByRole("link", { name: "S’inscrire à nouveau" })).toBeVisible();
  await done.getByRole("button", { name: "Fermer" }).click();
  await expect(mine).toHaveAttribute("data-status", "cancelled");
  await expect(mine.getByRole("button", { name: /Annuler mon inscription/ })).toHaveCount(0);
  // No longer among the events to attend, and a way back in.
  await expect(page.getByRole("link", { name: /À venir · 0/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Inscriptions annulées" })).toBeVisible();
  await expect(mine.getByRole("link", { name: "S’inscrire à nouveau" })).toHaveAttribute(
    "href",
    `/fr/evenements/${event.slug}/inscription`,
  );

  await page.goto(firstCard);
  await expect(card(page)).toHaveAttribute("data-state", "cancelled");
  await expect(page.getByTestId("card-qr")).toHaveCount(0);

  const secondCard = await registerThroughTheForm(page, event.slug);
  expect(secondCard).not.toBe(firstCard);
  await expect(card(page)).toHaveAttribute("data-state", "valid");
  expect(await countConfirmed(event.id)).toBe(1);
});

test("the card page lets its signed-in owner cancel", async ({ page }) => {
  const event = await seedRegistrationEvent({ title: "Soirée contes" });
  await completeProfile(await authenticate(page));
  await registerThroughTheForm(page, event.slug);
  await page.getByRole("button", { name: "Annuler mon inscription" }).click();
  await page
    .getByRole("dialog", { name: "Annuler votre inscription ?" })
    .getByRole("button", { name: "Oui, annuler mon inscription" })
    .click();
  await page.getByTestId("cancel-done").getByRole("button", { name: "Fermer" }).click();
  await expect(card(page)).toHaveAttribute("data-state", "cancelled");
  await expect(page.getByRole("button", { name: "Annuler mon inscription" })).toHaveCount(0);
});

test("on a desktop screen cancelling asks in a dialog centred on the page", async ({ page }) => {
  const event = await seedRegistrationEvent({ title: "Soirée au centre" });
  await completeProfile(await authenticate(page));
  await page.setViewportSize({ width: 1280, height: 800 });
  await registerThroughTheForm(page, event.slug);
  await page.getByRole("button", { name: "Annuler mon inscription" }).click();
  const dialog = page.getByRole("dialog", { name: "Annuler votre inscription ?" });
  await expect(dialog).toBeVisible();
  // Measured once the opening animation has settled.
  const offCentre = async () => {
    const box = await dialog.boundingBox();
    return box
      ? Math.max(Math.abs(box.x + box.width / 2 - 640), Math.abs(box.y + box.height / 2 - 400))
      : 999;
  };
  await expect.poll(offCentre).toBeLessThanOrEqual(2);
  // Both answers on one row, ending with the cancellation.
  const keep = await dialog.getByRole("button", { name: "Garder ma place" }).boundingBox();
  const confirm = await dialog
    .getByRole("button", { name: "Oui, annuler mon inscription" })
    .boundingBox();
  expect(keep && confirm && Math.abs(keep.y - confirm.y)).toBeLessThanOrEqual(1);
  expect(keep && confirm && keep.x < confirm.x).toBe(true);
  await expectNoAccessibilityViolations(page, { exclude: BASE_UI_FOCUS_GUARDS });
  await dialog.getByRole("button", { name: "Garder ma place" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card(page)).not.toHaveAttribute("data-state", "cancelled");
});

test("the email's cancel link needs sign-in and works only for the owner", async ({ page }) => {
  // Two registrations are written directly below: the stored count must match them.
  const event = await seedRegistrationEvent({ title: "Ciné-club", registered: 2 });
  const strangers = await insertRegistration(event.id, { first: "Sara", last: "Al Harbi" });
  await page.goto(`/fr/inscriptions/annuler/${strangers}`);
  await expect(page).toHaveURL(/\/fr\/connexion/);

  const email = await authenticate(page);
  await completeProfile(email);
  await page.goto(`/fr/inscriptions/annuler/${strangers}`);
  await expect(page.getByRole("heading", { name: "Cette page n’existe pas" })).toBeVisible();
  expect(await countConfirmed(event.id)).toBe(1);

  const own = await insertRegistration(event.id, { first: "A", last: "B" }, "confirmed", email);
  await page.goto(`/fr/inscriptions/annuler/${own}`);
  await page.getByRole("button", { name: "Oui, annuler mon inscription" }).click();
  await expect(page.getByTestId("cancel-done")).toContainText("Inscription annulée");
  expect(await countConfirmed(event.id)).toBe(1);
  await page.reload();
  await expect(page.getByText("Cette inscription est déjà annulée.")).toBeVisible();
});

test("in Arabic: past events with attendance, and a cancelled event's card", async ({
  page,
}, testInfo) => {
  const past = await seedRegistrationEvent({
    title: "Past night",
    titleAr: "ليلة مضت",
    startsInDays: -3,
  });
  const called = await seedRegistrationEvent({
    title: "Called off",
    titleAr: "فعالية ملغاة",
    qrEnabled: true,
  });
  const email = await authenticate(page, "user", "ar");
  await completeProfile(email);
  await insertRegistration(past.id, { first: "A", last: "B" }, "confirmed", email);
  const calledCard = await insertRegistration(
    called.id,
    { first: "A", last: "B" },
    "confirmed",
    email,
  );
  await cancelEvent(called.id);

  await page.goto("/ar/registrations");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(item(page, "فعالية ملغاة")).toContainText("الفعالية ملغاة");
  await expect(page.getByTestId("next-event")).toHaveCount(0);
  if (testInfo.project.name === "mobile-chromium") {
    await mkdir(SCREENS, { recursive: true });
    await page.screenshot({ path: `${SCREENS}/ar-upcoming.png`, fullPage: true });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByRole("link", { name: /السابقة · 1/ }).click();
  await expect(page).toHaveURL(/tab=past/);
  const shown = item(page, "ليلة مضت");
  // Nothing was recorded at the door: the row claims neither presence nor confirmation.
  await expect(shown).not.toContainText("الحضور");
  await expect(shown.getByRole("link", { name: "عرض بطاقتي" })).toBeVisible();
  if (testInfo.project.name === "mobile-chromium")
    await page.screenshot({ path: `${SCREENS}/ar-past.png`, fullPage: true });

  await page.goto(`/ar/cards/${calledCard}`);
  await expect(card(page)).toHaveAttribute("data-state", "event_cancelled");
  await expect(page.getByTestId("card-qr")).toHaveCount(0);
});
