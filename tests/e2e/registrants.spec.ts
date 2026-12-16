import { mkdir } from "node:fs/promises";

import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { checkAdminLayout } from "./helpers/admin-visual";
import { authenticate } from "./helpers/auth";
import { chooseOption } from "./helpers/fields";
import { giveEventTo, readExportAudits } from "./helpers/registrants";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({ viewport: { width: 360, height: 800 } });

const SCREENS = "/tmp/hec-registrants-screens";

test("the organizer follows, filters and exports the registrants; the export is logged", async ({
  browser,
  page,
}, testInfo) => {
  const event = await seedRegistrationEvent({ title: "Salon des écoles", capacity: 50 });
  await insertRegistration(event.id, { first: "Aïcha", last: "Mint Ahmed" });
  await insertRegistration(event.id, { first: "Omar", last: "Ba" });
  await insertRegistration(event.id, { first: "Sara", last: "Harbi" }, "cancelled");
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  await page.goto(`/fr/organizer/events/${event.id}/overview`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Salon des écoles");
  await page
    .getByRole("navigation", { name: "Pages de l’événement" })
    .getByRole("link", { name: /^Inscrits/ })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Inscrits" })).toBeVisible();
  await expect(page.getByText("1–3 sur 3", { exact: true })).toBeVisible();

  // A new registration appears on refresh without a page reload, highlighted.
  await insertRegistration(event.id, { first: "Nora", last: "Dosari" });
  await page.getByRole("button", { name: "Actualiser" }).click();
  await expect(page.getByText("1–4 sur 4", { exact: true })).toBeVisible();
  await expect(page.locator("li[data-fresh]")).toContainText("Nora Dosari");

  // Detail sheet: the snapshot and the consent.
  await page.getByRole("button", { name: /^Aïcha Mint Ahmed/ }).click();
  const sheet = page.getByRole("dialog", { name: "Aïcha Mint Ahmed" });
  await expect(sheet).toContainText("Consentement");
  await expect(sheet).toContainText("version fixture");
  await sheet.getByRole("button", { name: "Fermer" }).click();

  // Filters.
  await page.getByRole("link", { name: "Annulés" }).click();
  await expect(page).toHaveURL(/status=cancelled/);
  await expect(page.getByText("1–1 sur 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sara Harbi/ })).toBeVisible();
  await page.getByRole("link", { name: "Tous" }).click();
  await expect(page.getByText("1–4 sur 4", { exact: true })).toBeVisible();
  const search = page.getByRole("searchbox", { name: "Rechercher par nom ou téléphone" });
  await search.fill("omar");
  await search.press("Enter");
  await expect(page).toHaveURL(/q=omar/);
  await expect(page.getByText("1–1 sur 1", { exact: true })).toBeVisible();
  // The search shows as a chip that removes it.
  const chips = page.getByRole("list", { name: fr.registrants.chips.label });
  await expect(chips).toContainText("« omar »");

  if (testInfo.project.name === "mobile-chromium") {
    await mkdir(SCREENS, { recursive: true });
    await page.screenshot({ path: `${SCREENS}/fr-list-360.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  }

  // Export the filtered list: the notice, the file, and one audit row.
  await page.getByRole("button", { name: "Exporter", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Exporter la liste" });
  await expect(dialog).toContainText("Vous êtes responsable des données exportées.");
  await expect(dialog).toContainText("1 inscrit sera exporté");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("link", { name: "Exporter (Excel)" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^salon-des-[\w-]+-\d{4}-\d{2}-\d{2}\.xlsx$/);
  await expect(dialog.getByRole("status")).toHaveText(fr.registrants.export.started);
  await expect
    .poll(async () => (await readExportAudits(event.id)).map((row) => row.metadata))
    .toEqual([{ count: 1, format: "xlsx", filters: { search: true } }]);
  await dialog.getByRole("button", { name: fr.registrants.export.close }).click();

  // Removing the chip brings everyone back; a search with no match offers a way out.
  await chips.getByRole("link").click();
  await expect(page.getByText("1–4 sur 4", { exact: true })).toBeVisible();
  await search.fill("personne");
  await search.press("Enter");
  await expect(page.getByText(fr.registrants.emptyFiltered)).toBeVisible();
  await page.getByRole("link", { name: fr.registrants.filters.reset }).click();
  await expect(page.getByText("1–4 sur 4", { exact: true })).toBeVisible();

  // Oldest first puts the first registrant on top.
  await page.getByRole("link", { name: fr.registrants.order.showOldest }).click();
  await expect(page).toHaveURL(/order=oldest/);
  await expect(page.getByRole("button", { name: /^(Aïcha|Omar|Sara|Nora)/ }).first()).toHaveText(
    "Aïcha Mint Ahmed",
  );

  // A separate administrator can find the organizer's export in the audit log.
  const adminContext = await browser.newContext({
    viewport: { width: 360, height: 800 },
  });
  try {
    const admin = await adminContext.newPage();
    await authenticate(admin, "admin");
    await admin.goto(`/fr/admin/audit-log?entityType=event&entity=${event.id}`);
    await expect(admin.getByRole("heading", { level: 1 })).toHaveText(fr.auditLog.title);
    // On a phone the filters fold away behind one button, showing how many apply.
    await admin.getByRole("button", { name: "Filtres (2)" }).click();
    await chooseOption(
      admin,
      admin.getByRole("combobox", { name: fr.auditLog.filters.family }),
      fr.auditLog.families.exports,
    );
    await admin.getByRole("searchbox", { name: fr.auditLog.filters.actor }).fill(email);
    await admin.getByRole("button", { name: fr.auditLog.filters.apply }).click();
    await expect(admin).toHaveURL(/family=exports/);
    await expect(admin).toHaveURL(/actor=/);
    const exportDescription = `1 inscrit exporté de « Salon des écoles ${event.slug.slice(-8)} » en Excel`;
    const exportEntry = admin.getByRole("link", { name: new RegExp(exportDescription) });
    await expect(exportEntry).toBeVisible();
    await checkAdminLayout(admin, testInfo, "audit-log-fr");
    const filtered = new URL(admin.url());
    const [csv] = await Promise.all([
      admin.waitForEvent("download"),
      admin.getByRole("link", { name: fr.auditLog.filters.export, exact: true }).click(),
    ]);
    expect(csv.suggestedFilename()).toMatch(/^audit-log-\d{4}-\d{2}-\d{2}\.csv$/);
    await exportEntry.click();
    await expect(admin.getByRole("heading", { name: exportDescription })).toBeVisible();
    await expect(admin.getByText("registrants.exported", { exact: true })).toBeVisible();
    await checkAdminLayout(admin, testInfo, "audit-entry-fr");

    const detailPath = new URL(admin.url()).pathname.slice(3);
    await admin.goto(`/ar${detailPath}`);
    await expect(admin.getByRole("heading", { level: 1 })).toContainText("Salon des écoles");
    await expect(admin.locator("html")).toHaveAttribute("dir", "rtl");
    await checkAdminLayout(admin, testInfo, "audit-entry-ar");
    await admin.goto(`/ar${filtered.pathname.slice(3)}${filtered.search}`);
    await expect(admin.getByRole("heading", { level: 1 })).toHaveText(ar.auditLog.title);
    await checkAdminLayout(admin, testInfo, "audit-log-ar");
  } finally {
    await adminContext.close();
  }

  // Arabic, right to left, at 360 px.
  await page.goto(`/ar/organizer/events/${event.id}/registrants`);
  await expect(page.getByRole("heading", { level: 1, name: "المسجّلون" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (testInfo.project.name === "mobile-chromium") {
    await page.screenshot({ path: `${SCREENS}/ar-list-360.png`, fullPage: true });
    await page.goto(`/ar/organizer/events/${event.id}/overview`);
    await expect(
      page.getByRole("heading", { level: 2, name: ar.eventOverview.shortcuts.title }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await page.screenshot({ path: `${SCREENS}/ar-overview-360.png`, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/fr/organizer/events/${event.id}/registrants`);
    await expect(page.getByRole("table")).toBeVisible();
    await page.screenshot({ path: `${SCREENS}/fr-list-1280.png`, fullPage: true });
    await page.goto(`/fr/organizer/events/${event.id}/overview`);
    // From lg the sidebar leads to the event's pages: their phone list is hidden.
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Salon des écoles");
    await expect(
      page.getByRole("navigation", { name: fr.eventOverview.shortcuts.title }),
    ).toBeHidden();
    await page.screenshot({ path: `${SCREENS}/fr-overview-1280.png`, fullPage: true });
  }
});
