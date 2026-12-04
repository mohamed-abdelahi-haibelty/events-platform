import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { expectNoAccessibilityViolations } from "./helpers/axe";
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
  // Pour vous, Cette semaine, one city, three domains, Cherche sponsors, Tous les filtres.
  const shortcuts = page.getByRole("navigation", { name: fr.home.shortcuts });
  await expect(shortcuts.getByRole("link")).toHaveCount(8);
  await expect(shortcuts.getByRole("link").first()).toHaveText(fr.home.forYou);
  await expect(shortcuts.getByRole("link").last()).toHaveText(fr.home.allFilters);

  const cards = main.locator("li[data-card-position]");
  await expect(cards.first().getByText(fr.eventCard.featured, { exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: fr.home.becomeOrganizer })).toHaveAttribute(
    "href",
    "/fr/devenir-organisateur",
  );
  // Phone-only parts are not shown on a desktop.
  await expect(main.getByRole("heading", { name: fr.home.byCity })).toBeHidden();
  await expect(main.getByRole("link", { name: fr.home.agencyAction })).toBeHidden();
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
  await expect(shortcuts.getByRole("link").filter({ visible: true })).toHaveCount(4);
});
