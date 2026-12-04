import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { PRIVACY_POLICY_VERSION } from "../../src/lib/config";
import { authenticate, readSignInCode } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { chooseDate, chooseOption, SEEDED_CITY } from "./helpers/fields";
import { closeRegistrationOffers } from "./helpers/push";
import {
  ageRegistrations,
  completeProfile,
  countConfirmed,
  ORGANIZER_NAME,
  readRegistrations,
  seedRegistrationEvent,
} from "./helpers/registrations";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

const SCREENS = "/tmp/hec-registration-screens";
const acceptPolicy = (page: Page) => page.locator("[data-consent]").getByRole("checkbox");
const consentList = (page: Page) =>
  page
    .locator("[data-consent-field]")
    .evaluateAll((items) => items.map((item) => (item as HTMLElement).dataset.consentField));

test("a new visitor signs up, completes the profile, answers and is registered", async ({
  page,
}, testInfo) => {
  const event = await seedRegistrationEvent({ title: "Forum MauriSup", studentForum: true });
  const email = `registration-${randomUUID()}@example.test`;
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });

  await page.goto(`/fr/evenements/${event.slug}`);
  await page.getByRole("link", { name: "S’inscrire" }).click();
  // Signed out: sign in first, then straight back to the registration page.
  await expect(page).toHaveURL(/\/fr\/connexion\?next=.*inscription/);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator('input[name="code"]')).toBeVisible();
  await page.locator('input[name="code"]').fill(await readSignInCode(email));
  await page.locator("form").last().locator('button[type="submit"]').click();
  await expect(page).toHaveURL(new RegExp(`/fr/evenements/${event.slug}/inscription$`));

  // A new account: the profile is completed here, in one step.
  await expect(page.getByRole("heading", { name: "Complétez votre profil" })).toBeVisible();
  await page.locator('input[name="firstName"]').fill("Sara");
  await page.locator('input[name="lastName"]').fill("Exemple");
  await chooseDate(page, page.locator('[data-field="birthDate"]'), "2000-01-01");
  await page.locator('input[name="phone"]').fill("22 12 34 56");
  await chooseOption(page, page.locator('[data-field="cityId"]'), SEEDED_CITY);
  await page.getByRole("button", { name: "Continuer" }).click();

  // The form: the profile prefilled, only the event's own questions.
  await expect(page.getByRole("heading", { name: "Données transmises" })).toBeVisible();
  await expect(page.getByText("Sara Exemple")).toBeVisible();
  await expect(page.getByText("+22222123456")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Questions de l’organisateur" })).toBeVisible();
  expect(await consentList(page)).toEqual(["first_name", "last_name", "phone", "city"]);
  await expect(page.getByText(`Ce que ${ORGANIZER_NAME} recevra`)).toBeVisible();
  await expect(page.getByRole("link", { name: /politique de confidentialité/ })).toHaveAttribute(
    "href",
    "/fr/confidentialite",
  );
  await expectNoAccessibilityViolations(page);
  if (testInfo.project.name === "mobile-chromium") {
    await mkdir(SCREENS, { recursive: true });
    await page.screenshot({ path: `${SCREENS}/fr-form.png`, fullPage: true });
  }

  await chooseOption(page, page.getByLabel(/Niveau d’études/), "Licence");
  await chooseOption(page, page.getByLabel(/^Filière/), "Droit");
  const register = page.getByRole("button", { name: "S’inscrire" });
  // Impossible without accepting the privacy policy.
  await expect(register).toBeDisabled();
  await acceptPolicy(page).click();
  await expect(register).toBeEnabled();
  await register.click();
  await closeRegistrationOffers(page);

  await expect(page.getByRole("heading", { name: "C’est fait !" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Voir ma carte" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ajouter au calendrier" })).toHaveAttribute(
    "href",
    new RegExp(`/api/events/${event.slug}/ics`),
  );
  if (testInfo.project.name === "mobile-chromium")
    await page.screenshot({ path: `${SCREENS}/fr-success.png`, fullPage: true });

  // What is stored is exactly what was shown.
  const [stored] = await readRegistrations(email, event.id);
  // jsonb orders keys its own way: compare the sets.
  expect(Object.keys(stored?.sharedProfile ?? {}).sort()).toEqual([
    "city",
    "first_name",
    "last_name",
    "phone",
  ]);
  expect(stored?.consentPolicyVersion).toBe(PRIVACY_POLICY_VERSION);
  expect(Object.keys(stored?.answers ?? {})).toHaveLength(2);

  // Registered: the event page offers the card. The registration page shows the
  // confirmation for a while, then goes to the card.
  await page.goto(`/fr/evenements/${event.slug}`);
  await expect(page.getByRole("link", { name: "Voir ma carte" })).toBeVisible();
  await page.goto(`/fr/evenements/${event.slug}/inscription`);
  await expect(page.getByRole("heading", { name: "C’est fait !" })).toBeVisible();
  await ageRegistrations(event.id);
  await page.goto(`/fr/evenements/${event.slug}/inscription`);
  await expect(page).toHaveURL(/\/fr\/carte\/[A-Za-z0-9_-]{22}$/);
  await expect(page.getByTestId("registration-card")).toContainText("Sara");
});

test("a returning participant registers for an event without questions in one tap", async ({
  page,
}) => {
  const event = await seedRegistrationEvent({ title: "Soirée découverte" });
  const email = await authenticate(page);
  await completeProfile(email);
  await page.goto(`/fr/evenements/${event.slug}`);
  await page.getByRole("link", { name: "S’inscrire" }).click();
  await expect(page.getByRole("heading", { name: "Données transmises" })).toBeVisible();
  await expect(page.getByText("Aïcha Mint Ahmed")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Questions de l’organisateur" })).toHaveCount(0);
  expect(await consentList(page)).toEqual(["first_name", "last_name"]);

  // One checkbox, one tap.
  await acceptPolicy(page).click();
  await page.getByRole("button", { name: "S’inscrire" }).click();
  await closeRegistrationOffers(page);
  await expect(page.getByRole("heading", { name: "C’est fait !" })).toBeVisible();
  expect(await readRegistrations(email, event.id)).toHaveLength(1);
});

test("on a desktop screen the form sits beside the event, under the top bar", async ({ page }) => {
  const event = await seedRegistrationEvent({ title: "Soirée en deux colonnes" });
  await completeProfile(await authenticate(page));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/fr/evenements/${event.slug}/inscription`);

  const heading = page.getByRole("heading", { level: 1, name: "Confirmer votre inscription" });
  await expect(heading).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  const trail = page.getByRole("navigation", { name: "Fil d’Ariane" });
  await expect(trail.getByRole("link", { name: "Soirée en deux colonnes" })).toBeVisible();
  await expect(page.getByText("votre profil est réutilisé, rien à retaper")).toBeVisible();
  // The event on the start side, the title and the form on the end side.
  const eventTitle = await page.getByText("Soirée en deux colonnes").last().boundingBox();
  const title = await heading.boundingBox();
  expect(eventTitle && title && eventTitle.x + eventTitle.width < title.x).toBe(true);
  await expectNoAccessibilityViolations(page);

  await acceptPolicy(page).click();
  await page.getByRole("button", { name: "S’inscrire" }).click();
  await closeRegistrationOffers(page);
  await expect(page.getByRole("heading", { name: "C’est fait !" })).toBeVisible();
});

test("the last place: two people submit together, one is in, the other is told it is full", async ({
  browser,
}) => {
  const event = await seedRegistrationEvent({ title: "Atelier complet", capacity: 1 });
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const pages = await Promise.all(contexts.map((context) => context.newPage()));
  for (const page of pages) {
    await completeProfile(await authenticate(page));
    await page.goto(`/fr/evenements/${event.slug}/inscription`);
    await acceptPolicy(page).click();
    await expect(page.getByRole("button", { name: "S’inscrire" })).toBeEnabled();
  }
  await Promise.all(pages.map((page) => page.getByRole("button", { name: "S’inscrire" }).click()));
  await Promise.all(pages.map((page) => closeRegistrationOffers(page)));
  const outcome = (page: Page) =>
    page
      .getByRole("heading", { name: "C’est fait !" })
      .or(page.getByText("Cet événement est complet."))
      .first();
  await Promise.all(pages.map((page) => expect(outcome(page)).toBeVisible()));
  const done = await Promise.all(
    pages.map((page) => page.getByRole("heading", { name: "C’est fait !" }).isVisible()),
  );
  expect(done.filter(Boolean)).toHaveLength(1);
  const loser = pages[done.indexOf(false)];
  if (!loser) throw new Error("Both registrations succeeded");
  await expect(
    loser.locator("[data-outcome=closed]").getByRole("link", { name: "Retour à l’événement" }),
  ).toBeVisible();
  expect(await countConfirmed(event.id)).toBe(1);

  // Coming back later: the page says the event is full.
  await loser.goto(`/fr/evenements/${event.slug}/inscription`);
  await expect(loser.getByRole("heading", { name: "Inscription impossible" })).toBeVisible();
  await expect(loser.getByText("Complet", { exact: true })).toBeVisible();
  await Promise.all(contexts.map((context) => context.close()));
});

test("the whole flow in Arabic at 360 px", async ({ page }, testInfo) => {
  const event = await seedRegistrationEvent({
    title: "Forum des études",
    titleAr: "منتدى الدراسات",
    studentForum: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await completeProfile(await authenticate(page, "user", "ar"));
  await page.goto(`/ar/events/${event.slug}/register`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { name: "التسجيل", level: 1 })).toBeVisible();
  // The desktop trail repeats the title, hidden on a phone.
  await expect(page.getByText("منتدى الدراسات").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "أسئلة المنظّم" })).toBeVisible();
  await expectNoAccessibilityViolations(page);
  // Nothing wider than the screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (testInfo.project.name === "mobile-chromium") {
    await mkdir(SCREENS, { recursive: true });
    await page.screenshot({ path: `${SCREENS}/ar-form.png`, fullPage: true });
  }

  await chooseOption(page, page.getByLabel(/المستوى الدراسي/), "الإجازة");
  await chooseOption(page, page.getByLabel(/^الشعبة/), "القانون");
  await acceptPolicy(page).click();
  await page.getByRole("button", { name: "سجّل" }).click();
  await closeRegistrationOffers(page);
  await expect(page.getByRole("heading", { name: "تمّ!" })).toBeVisible();
  await expectNoAccessibilityViolations(page);
  if (testInfo.project.name === "mobile-chromium")
    await page.screenshot({ path: `${SCREENS}/ar-success.png`, fullPage: true });
});
