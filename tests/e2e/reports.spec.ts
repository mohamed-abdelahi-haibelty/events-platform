import { mkdir } from "node:fs/promises";

import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { authenticate } from "./helpers/auth";
import { giveEventTo } from "./helpers/registrants";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";
import { checkInFixtures, readReportAudits } from "./helpers/reports";

// These journeys write fixtures straight into the local test database.
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({ viewport: { width: 360, height: 800 } });

const SCREENS = ".verify/report-screens";

test("the organizer reads the report, exports it to Excel and prints it in Arabic", async ({
  page,
}, testInfo) => {
  const event = await seedRegistrationEvent({
    title: "Forum des métiers",
    titleAr: "منتدى المهن",
    qrEnabled: true,
    startHourUtc: 10,
  });
  const aicha = await insertRegistration(event.id, { first: "Aïcha", last: "Mint Ahmed" });
  const omar = await insertRegistration(event.id, { first: "Omar", last: "Ba" });
  await insertRegistration(event.id, { first: "Sara", last: "Harbi" });
  await insertRegistration(event.id, { first: "Nora", last: "Dosari" }, "cancelled");
  await checkInFixtures(event.id, [aicha, omar]);
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);
  await page.addInitScript(() => {
    window.print = () => document.documentElement.setAttribute("data-printed", "true");
  });

  await page.goto(`/fr/organizer/events/${event.id}/overview`);
  await page.getByRole("link", { name: /^Rapport/ }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Rapport de participation" }),
  ).toBeVisible();

  // The seeded numbers: 3 confirmed, 1 cancelled; 2 present, 67 %.
  const stat = (region: string, label: string) =>
    page.getByRole("region", { name: region }).getByText(label, { exact: true }).locator("..");
  // The summary leads with the result; cancellations sit with the registrations.
  await expect(stat("En bref", "Inscrits")).toContainText("3");
  await expect(stat("En bref", "Inscrits")).toContainText("3 en ligne · 0 sur place");
  await expect(stat("En bref", "Présents")).toContainText("2");
  await expect(stat("En bref", "Taux de présence")).toContainText(/67\s?%/);
  await expect(page.getByRole("region", { name: "Inscriptions" })).toContainText("1 annulation");
  await expect(page.getByTestId("report-phase")).toContainText(/chiffres au/);
  await expect(page.getByRole("heading", { level: 3, name: "Affluence par heure" })).toBeVisible();
  await expect(page.getByRole("img", { name: /Histogramme des arrivées par heure/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (testInfo.project.name === "mobile-chromium") {
    await mkdir(SCREENS, { recursive: true });
    await page.screenshot({ path: `${SCREENS}/fr-report-360.png`, fullPage: true });
  }

  // Excel: the workbook downloads, and the export is logged.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Exporter (Excel)" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/-report-\d{4}-\d{2}-\d{2}\.xlsx$/);
  await expect
    .poll(async () => (await readReportAudits(event.id)).map((row) => row.metadata))
    .toEqual([{ format: "xlsx" }]);

  // Arabic: the print version (Save as PDF) is logged, then printed right to left.
  await page.goto(`/ar/organizer/events/${event.id}/report`);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1, name: "تقرير المشاركة" })).toBeVisible();
  await expect(async () => {
    await page.getByRole("button", { name: "حفظ بصيغة PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-printed", "true", { timeout: 2000 });
  }).toPass();
  await expect
    .poll(async () => (await readReportAudits(event.id)).map((row) => row.metadata))
    .toContainEqual({ format: "pdf" });
  if (testInfo.project.name === "mobile-chromium")
    await page.screenshot({ path: `${SCREENS}/ar-report-360.png`, fullPage: true });

  await page.emulateMedia({ media: "print" });
  const printHeader = page.locator("header.rp-print-only");
  await expect(printHeader).toBeVisible();
  await expect(printHeader).toContainText("منتدى المهن");
  await expect(printHeader).toContainText("Forum des études");
  for (const nav of await page.locator("nav").all()) await expect(nav).toBeHidden();
  await expect(page.getByRole("button", { name: "حفظ بصيغة PDF" })).toBeHidden();
  await expect(page.getByText("الحاضرون", { exact: true })).toBeVisible();
  if (testInfo.project.name === "mobile-chromium") {
    await page.screenshot({ path: `${SCREENS}/ar-print.png`, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ media: "screen" });
    await page.goto(`/fr/organizer/events/${event.id}/report`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.screenshot({ path: `${SCREENS}/fr-report-1280.png`, fullPage: true });
  }
});

test("a free event's report shows registrations and a locked attendance preview", async ({
  page,
}) => {
  const event = await seedRegistrationEvent({ title: "Atelier gratuit" });
  await insertRegistration(event.id, { first: "Aïcha", last: "Mint Ahmed" });
  const email = await authenticate(page);
  await completeProfile(email);
  await giveEventTo(event.id, email);

  await page.goto(`/fr/organizer/events/${event.id}/report`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Rapport de participation" }),
  ).toBeVisible();
  const attendance = page.getByRole("region", { name: "Présence" });
  await expect(attendance).toContainText("Option payante");
  await expect(attendance.getByRole("link", { name: "Découvrir l’option" })).toHaveAttribute(
    "href",
    `/fr/organizer/events/${event.id}/options`,
  );
  await expect(page.getByText("Taux de présence", { exact: true })).toHaveCount(0);

  // The upsell stays on screen: the printed report (the PDF) never carries it.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("report-locked")).toBeHidden();
  await expect(
    page.getByRole("region", { name: "En bref" }).getByText("Inscrits", { exact: true }),
  ).toBeVisible();
});
