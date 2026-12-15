import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { expectNoAccessibilityViolations } from "./helpers/axe";
import { CALENDAR_FIXTURES as F } from "../helpers/calendar-fixtures";
import fr from "../../src/messages/fr.json";

// The home grid needs the synthetic calendar seeded by the local browser-test server.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

test.beforeEach(async ({ page }) => {
  // Entrance animations would otherwise be caught mid-fade by the contrast check.
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("on a desktop screen the home page follows the design's grid", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/fr");
  const main = page.getByRole("main");

  await expect(main.getByRole("heading", { level: 2, name: fr.home.installTitle })).toBeVisible();
  await expect(main.getByRole("link", { name: fr.home.installAction })).toHaveAttribute(
    "href",
    "/fr/install",
  );
  // Pour vous, Tous les filtres, Cherche sponsors.
  const shortcuts = page.getByRole("navigation", { name: fr.home.shortcuts });
  await expect(shortcuts.getByRole("link")).toHaveCount(3);
  await expect(shortcuts.getByRole("link").first()).toHaveText(fr.home.forYou);
  await expect(shortcuts.getByRole("link").last()).toHaveText(fr.home.sponsors);
  // Dates first, then the cities with the most events.
  const quick = page.getByRole("navigation", { name: fr.home.quickSearch });
  await expect(quick.getByRole("link").first()).toHaveAttribute("href", /date=today/);
  await expect(quick.locator('a[href*="city="]').first()).toBeVisible();

  const cards = main.locator("li[data-card-position]");
  // "Prochain événement", or, when another journey's event is under way, "En cours".
  await expect(
    cards
      .first()
      .getByText(new RegExp(`^${fr.eventCard.featured}$|^En cours`))
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await expect(main.getByRole("link", { name: fr.home.becomeOrganizer })).toHaveAttribute(
    "href",
    "/fr/devenir-organisateur",
  );
  // Browsing by city and domain, and the agency, are offered on a desktop too.
  await expect(main.getByRole("heading", { name: fr.home.byCity })).toBeVisible();
  await expect(main.getByRole("heading", { name: fr.home.byDomain })).toBeVisible();
  await expect(main.getByRole("link", { name: fr.home.agencyAction })).toBeVisible();
  await expectNoAccessibilityViolations(page);
});

test("on a phone the home page keeps its own sections", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/fr");
  const main = page.getByRole("main");

  await expect(main.getByRole("heading", { name: fr.home.byCity })).toBeVisible();
  await expect(main.getByRole("link", { name: fr.home.organizersAction })).toBeVisible();
  await expect(main.getByRole("link", { name: fr.home.installAction })).toBeHidden();
  await expect(main.getByText(fr.eventCard.featured, { exact: true })).toBeHidden();
  const shortcuts = page.getByRole("navigation", { name: fr.home.shortcuts });
  await expect(shortcuts.getByRole("link").filter({ visible: true })).toHaveCount(3);
});

test("the home page searches the calendar, with and without JavaScript", async ({ browser }) => {
  for (const javaScriptEnabled of [true, false]) {
    const context = await browser.newContext({ javaScriptEnabled });
    const page = await context.newPage();
    await page.goto("/fr");
    const field = page.getByRole("main").getByRole("searchbox");
    await field.fill(F.match);
    await field.press("Enter");
    await expect(page).toHaveURL(/\/fr\/evenements\?q=/);
    await expect(page.locator("#calendar-results li[data-card-position] h3").first()).toHaveText(
      F.match,
    );
    await context.close();
  }
});
