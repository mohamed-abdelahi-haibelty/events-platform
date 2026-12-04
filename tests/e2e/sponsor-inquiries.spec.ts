import { mkdir } from "node:fs/promises";

import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { giveEventTo } from "./helpers/registrants";
import { readOutbox, seedSponsorEvent } from "./helpers/sponsors";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({ viewport: { width: 360, height: 800 } });

const SCREENS = ".verify/sponsor-screens";
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

test("a visitor filters events seeking sponsors and writes to the organizer, who reads it in the workspace", async ({
  page,
}, testInfo) => {
  const contactEmail = `sponsoring-${testInfo.project.name}-${Date.now()}@org.example`;
  const event = await seedSponsorEvent("Salon des sponsors", {
    name: "Mariem",
    email: contactEmail,
  });
  const sponsorEmail = `aminata-${testInfo.project.name}-${Date.now()}@nour.example`;
  const shoot = async (name: string) => {
    if (testInfo.project.name !== "mobile-chromium") return;
    await mkdir(SCREENS, { recursive: true });
    await page.screenshot({ path: `${SCREENS}/${name}.png`, fullPage: true });
  };

  // The visitor, not signed in: the calendar on the event's day, then the sponsors filter.
  await page.goto(`/fr/evenements?date=custom&from=${event.day}&to=${event.day}`);
  await page.getByRole("link", { name: /^Filtres/ }).click();
  const sheet = page.getByRole("dialog", { name: "Filtres" });
  await sheet.getByRole("checkbox", { name: /^Cherche des sponsors/ }).check();
  await sheet.getByRole("button", { name: "Voir les événements" }).click();
  await expect(page).toHaveURL(/sponsors=1/);
  const card = page.getByRole("listitem").filter({ hasText: /Salon des sponsors/ });
  await expect(card.getByRole("link", { name: "Devenir sponsor" })).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(360);

  await card.getByRole("heading", { name: /Salon des sponsors/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Salon des sponsors/ })).toBeVisible();
  await expect(page.getByText("Contact : Mariem")).toBeVisible();
  // The sponsor contact's address is never in the public HTML.
  expect(await page.content()).not.toContain(contactEmail);
  await page.getByRole("link", { name: "Contacter l’organisateur" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Devenir sponsor" })).toBeVisible();
  await expect(page.getByText("Contact sponsoring : Mariem")).toBeVisible();
  await expect(
    page.getByText("Vos coordonnées seront transmises à l’organisateur de cet événement."),
  ).toBeVisible();
  expect(await page.content()).not.toContain(contactEmail);
  await page.getByLabel("Nom", { exact: true }).fill("Aminata Diallo");
  await page.getByLabel("Entreprise ou organisation").fill("Nour Télécom");
  await page.getByLabel("E-mail").fill(sponsorEmail);
  await page
    .getByLabel("Message")
    .fill("Nous aimerions un stand.\nNotre dossier : https://nour.example/dossier");
  await shoot("fr-form-360");
  const send = page.getByRole("button", { name: "Envoyer à l’organisateur" });
  await expect(send).toBeEnabled({ timeout: 15_000 });
  await send.click();
  await expect(page.getByRole("heading", { name: "Message envoyé" })).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(360);

  // The organizer's email (reply-to the sponsor) and the sponsor's acknowledgement.
  await expect.poll(async () => (await readOutbox(contactEmail, "sponsor-inquiry")).length).toBe(1);
  await expect
    .poll(async () => (await readOutbox(sponsorEmail, "sponsor-inquiry-received")).length)
    .toBe(1);

  // The organizer, signed in: a badge on the overview, the inbox, the inquiry.
  const ownerEmail = await authenticate(page);
  await giveEventTo(event.id, ownerEmail);
  await page.goto(`/fr/organizer/events/${event.id}/overview`);
  const shortcut = page.getByRole("link", { name: /^Demandes de sponsoring/ });
  await expect(shortcut).toContainText("1 nouvelle");
  await shortcut.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Demandes de sponsoring" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Nour Télécom/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Nour Télécom" })).toBeVisible();
  const message = page.getByTestId("inquiry-message");
  await expect(message).toContainText("https://nour.example/dossier");
  // Links in a sponsor's message are plain text, never clickable.
  await expect(message.locator("a")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Répondre par e-mail" })).toHaveAttribute(
    "href",
    new RegExp(`^mailto:${encodeURIComponent(sponsorEmail)}\\?subject=`),
  );
  // Opening it filed it as read; the organizer archives it.
  await expect(page.getByText("Lue", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Archivée" }).click();
  await expect(page.getByRole("button", { name: "Lue" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Archivée" })).toHaveCount(0);
  expect(await noOverflow(page)).toBeLessThanOrEqual(360);
  await shoot("fr-inquiry-360");

  // Arabic, right to left, at 360 px: the form and the inbox.
  await page.goto(`/ar/organizer/events/${event.id}/sponsors`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1, name: "طلبات الرعاية" })).toBeVisible();
  await expect(page.getByText("مؤرشف", { exact: true })).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(360);
  await shoot("ar-inbox-360");
  await page.goto(`/ar/events/${event.slug}/sponsor`);
  await expect(page.getByRole("heading", { level: 1, name: "كن راعيًا" })).toBeVisible();
  expect(await noOverflow(page)).toBeLessThanOrEqual(360);
  await shoot("ar-form-360");
});

test("the For sponsors page explains the flow and opens the filtered calendar", async ({
  page,
}) => {
  for (const [path, heading] of [
    ["/fr/sponsors", "Pour les sponsors"],
    ["/ar/sponsors", "للرعاة"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    expect(await noOverflow(page)).toBeLessThanOrEqual(360);
  }
  await page.goto("/fr/sponsors");
  await page.getByRole("link", { name: "Voir les événements qui cherchent des sponsors" }).click();
  await expect(page).toHaveURL(/\/fr\/evenements\?sponsors=1/);
});

test("on a desktop screen the sponsor form sits beside the event and its privacy note", async ({
  page,
}, testInfo) => {
  const event = await seedSponsorEvent("Salon en deux colonnes", {
    name: "Mariem",
    email: `colonnes-${testInfo.project.name}-${Date.now()}@org.example`,
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/fr/evenements/${event.slug}/sponsoriser`);
  const heading = page.getByRole("heading", { level: 1, name: "Devenir sponsor" });
  const eventTitle = page.getByText(/^Salon en deux colonnes/);
  await expect(heading).toBeVisible();
  const [headingBox, eventBox] = await Promise.all([
    heading.boundingBox(),
    eventTitle.boundingBox(),
  ]);
  expect(headingBox && eventBox && headingBox.x > eventBox.x + eventBox.width).toBe(true);
  // The privacy note shows once, under the event.
  await expect(
    page.getByText(/Aucune donnée de participant/).filter({ visible: true }),
  ).toHaveCount(1);
});
