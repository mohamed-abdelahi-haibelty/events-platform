import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { checkAdminLayout } from "./helpers/admin-visual";
import { authenticate } from "./helpers/auth";

test.skip(Boolean(process.env.BASE_URL), "Local fixture journey");
test.use({ viewport: { width: 360, height: 800 } });

test("administrators see platform totals, trends, queues and operations", async ({
  page,
}, testInfo) => {
  await authenticate(page, "admin");
  await page.goto("/fr/admin");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.navigation.adminDashboard);
  // The work waiting comes first; a queue with nothing waiting is still one tap away.
  await expect(
    page.getByRole("heading", { name: fr.admin.dashboard.todo.title, exact: true }),
  ).toBeVisible();
  for (const label of Object.values({
    published: fr.admin.dashboard.headline.published,
    participants: fr.admin.dashboard.headline.participants,
    confirmed: fr.admin.dashboard.headline.confirmed,
    attendance: fr.admin.dashboard.headline.checkIns,
    rate: fr.admin.dashboard.headline.attendanceRate,
  })) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(fr.admin.dashboard.headline.attendanceDefinition)).toBeVisible();
  await expect(page.getByRole("heading", { name: fr.admin.dashboard.trends.title })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: fr.admin.dashboard.operations.title }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: fr.admin.queues.organizers, exact: false }).last(),
  ).toBeVisible();
  await page.getByRole("link", { name: fr.admin.dashboard.periods.days7 }).click();
  await expect(page).toHaveURL(/period=7/);
  await checkAdminLayout(page, testInfo, "platform-overview-fr");

  await page.goto("/ar/admin?period=7");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ar.navigation.adminDashboard);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(
    page.getByText(ar.admin.dashboard.headline.attendanceRate, { exact: true }),
  ).toBeVisible();
  await checkAdminLayout(page, testInfo, "platform-overview-ar");
});
