import { expect } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { user } from "../../src/db/schema/auth";
import { getTestDatabaseUrl } from "../helpers/db";
import { checkAdminLayout } from "./helpers/admin-visual";
import { authenticate } from "./helpers/auth";
import { giveEventTo } from "./helpers/registrants";
import { seedRegistrationEvent } from "./helpers/registrations";

test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");

test("account reasons, reactivation, and organizer event-day access are visible on mobile", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 800 });
  const ownerContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  try {
    const owner = await ownerContext.newPage();
    const email = await authenticate(owner);
    const title = `Accueil suspendu ${testInfo.project.name}`;
    const event = await seedRegistrationEvent({ title, startsInDays: 0 });
    await giveEventTo(event.id, email);

    await authenticate(page, "admin");
    await page.goto("/fr/admin/accounts");
    await page
      .getByRole("searchbox", { name: "Rechercher par nom, e-mail, téléphone ou organisateur" })
      .fill(email);
    await page.getByRole("button", { name: "Rechercher" }).click();
    await expect(page.getByRole("link", { name: new RegExp(email) })).toBeVisible();
    const list = new URL(page.url());
    await checkAdminLayout(page, testInfo, "accounts-list-fr");
    await page.goto(`/ar${list.pathname.slice(3)}${list.search}`);
    await expect(page.getByRole("heading", { level: 1, name: "الحسابات" })).toBeVisible();
    await checkAdminLayout(page, testInfo, "accounts-list-ar");
    await page.goto(list.href);
    await page.getByRole("link", { name: new RegExp(email) }).click();
    await expect(page.getByRole("heading", { name: "Actions sur le compte" })).toBeVisible();
    const detailUrl = new URL(page.url());
    await checkAdminLayout(page, testInfo, "account-detail-fr");
    // Every decision opens a confirmation step naming its effect before the reason box.
    const decide = async (button: string, reasonLabel: RegExp, reason: string) => {
      await page.getByRole("button", { name: button }).click();
      await page.getByRole("textbox", { name: reasonLabel }).fill(reason);
      await page.getByRole("button", { name: button }).click();
    };
    const organizerReason = /communiqué à l’organisateur/;
    const internalReason = /non envoyé à la personne/;
    await decide("Suspendre l’organisateur", organizerReason, "Examen de l’organisation en cours");
    await expect(page.getByText("Organisateur suspendu", { exact: true })).toBeVisible();
    await owner.goto("/fr/organizer");
    await owner.getByRole("link", { name: title }).click();
    await expect(owner).toHaveURL(/\/check-in$/);
    await expect(owner.getByRole("heading", { level: 1 })).toBeVisible();

    await decide("Rétablir l’organisateur", organizerReason, "Examen de l’organisation terminé");
    await expect(page.getByText("Organisateur rétabli", { exact: true })).toBeVisible();

    const reason = "Mise en attente de la vérification";
    await page.getByRole("button", { name: "Suspendre le compte" }).click();
    await expect(page.getByText(/ses sessions sont fermées tout de suite/)).toBeVisible();
    await page.getByRole("textbox", { name: internalReason }).fill(reason);
    await page.getByRole("button", { name: "Suspendre le compte" }).click();
    await expect(page.getByText("Compte suspendu", { exact: true })).toBeVisible();
    await expect(page.getByRole("note")).toContainText(reason);
    await owner.reload();
    await expect(owner.getByRole("heading", { level: 1 })).toContainText(/suspendu/i);

    const pool = new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
    try {
      const [account] = await drizzle(pool)
        .select({ banned: user.banned })
        .from(user)
        .where(eq(user.email, email));
      expect(account?.banned).toBe(true);
    } finally {
      await pool.end();
    }
    await decide("Réactiver le compte", internalReason, "Vérification terminée");
    await expect(page.getByText("Compte réactivé", { exact: true })).toBeVisible();
    await expect(
      page.locator("form").filter({ hasText: "Suspendre le compte" }).getByRole("status"),
    ).toHaveText("Décision enregistrée.");
    await page.goto(`/ar${detailUrl.pathname.slice(3)}`);
    await expect(page.getByRole("heading", { name: "إجراءات الحساب" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await checkAdminLayout(page, testInfo, "account-detail-ar");
  } finally {
    await ownerContext.close();
  }
});

test("an administrator's own account offers no suspension", async ({ page }) => {
  const email = await authenticate(page, "admin");
  await page.goto(`/fr/admin/accounts?q=${encodeURIComponent(email)}`);
  // The list marks the administrator's own row too.
  await expect(page.getByText("Vous", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole("link", { name: new RegExp(email) }).click();
  await expect(page.getByText(/C’est votre compte/)).toBeVisible();
  await expect(page.getByText("Vous", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Suspendre le compte" })).toHaveCount(0);
});
