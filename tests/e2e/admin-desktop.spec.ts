import { expect, type Locator } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";

// Signs in through the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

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

test("on a desktop screen the admin pages use the full width and the mockup tables", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await authenticate(page, "admin");

  // Accounts: the content runs to 24 px from the edge; the filters sit above the
  // table's own tile, whose column headings are in sentence case.
  await page.goto("/fr/admin/accounts");
  await expect(page.getByRole("heading", { level: 1, name: fr.adminAccounts.title })).toBeVisible();
  const main = await box(page.getByRole("main"));
  expect(Math.round(main.x + main.width)).toBe(1440 - 24);
  const filters = await box(page.getByRole("navigation", { name: fr.adminAccounts.status }));
  const table = page.getByRole("table", { name: fr.adminAccounts.title });
  expect(filters.y + filters.height).toBeLessThan((await box(table)).y);
  await expect(table.getByRole("columnheader").first()).toHaveCSS("text-transform", "none");
  await expectNoAccessibilityViolations(page);

  // Reference data: one row per entry with its three names and its actions.
  await page.goto("/fr/admin/taxonomy");
  await expect(page.getByRole("heading", { level: 1, name: fr.adminTaxonomy.title })).toBeVisible();
  const entries = page.getByRole("table", { name: fr.adminTaxonomy.caption });
  for (const column of ["nameFr", "slug", "nameAr", "nameEn"] as const)
    await expect(
      entries.getByRole("columnheader", { name: fr.adminTaxonomy.columns[column] }),
    ).toBeVisible();
  const firstRow = entries.getByRole("row").nth(1);
  await expect(firstRow.getByRole("link", { name: /^Modifier / })).toBeVisible();
  await expect(firstRow.getByRole("link", { name: /^Fusionner / })).toBeVisible();
  await expectNoAccessibilityViolations(page);

  // Arabic: the same table, right to left, with the interface language's names first.
  await page.goto("/ar/admin/taxonomy");
  await expect(page.getByRole("heading", { level: 1, name: ar.adminTaxonomy.title })).toBeVisible();
  const arEntries = page.getByRole("table", { name: ar.adminTaxonomy.caption });
  const [french, arabic] = await Promise.all([
    box(arEntries.getByRole("columnheader", { name: ar.adminTaxonomy.columns.nameFr })),
    box(arEntries.getByRole("columnheader", { name: ar.adminTaxonomy.columns.nameAr })),
  ]);
  expect(arabic.x).toBeGreaterThan(french.x);
  await expectNoAccessibilityViolations(page);
});
