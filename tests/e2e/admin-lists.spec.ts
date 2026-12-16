import { expect } from "@playwright/test";

import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { test } from "./helpers/security-fixture";

test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

test("the audit log: ready-made periods, a date that can be cleared, and nothing to export", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await authenticate(page, "admin");
  const f = fr.auditLog.filters;
  await page.goto("/fr/admin/audit-log");
  await page.getByRole("button", { name: fr.auditLog.presets.week }).click();
  await expect(page).toHaveURL(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);
  await expect(page.getByRole("button", { name: fr.auditLog.presets.week })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: f.clearFrom }).click();
  await page.getByRole("button", { name: f.apply }).click();
  await expect(page).not.toHaveURL(/from=/);
  await expect(page).toHaveURL(/to=/);

  await page.goto("/fr/admin/audit-log?actor=personne-de-ce-nom");
  await expect(page.getByText(f.exportEmpty)).toBeVisible();
  await expect(page.getByRole("button", { name: f.export })).toBeDisabled();
});

test("slash moves to the search of a list", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await authenticate(page, "admin");
  await page.goto("/fr/admin/accounts");
  const search = page.getByRole("searchbox", { name: fr.adminAccounts.search });
  await expect(async () => {
    await page.locator("body").press("/");
    await expect(search).toBeFocused({ timeout: 500 });
  }).toPass();
  await expect(search).toHaveValue("");
});
