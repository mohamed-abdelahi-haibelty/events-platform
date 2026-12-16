import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { completeProfile, readOrganizer, seedDocument, seedOrganizer } from "./helpers/organizer";

const SCREENS = "/tmp/hec-admin-screens";

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("journey: an organizer applies, an administrator approves, the organizer gets the workspace", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await mkdir(SCREENS, { recursive: true });
  const name = `Collectif Vérif ${randomUUID().slice(0, 8)}`;

  // The applicant: a pending application with one document; no workspace yet.
  const applicantContext = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const applicant = await applicantContext.newPage();
  const applicantEmail = await authenticate(applicant, "user", "fr");
  await completeProfile(applicantEmail);
  await seedOrganizer(applicantEmail, "pending", { name });
  const documentId = await seedDocument(applicantEmail);
  await applicant.goto("/fr/organizer");
  await expect(
    applicant.getByRole("navigation", { name: fr.navigation.organizerLabel }),
  ).toHaveCount(0);

  // The administrator finds the application through the queue's search.
  await page.setViewportSize({ width: 360, height: 800 });
  await authenticate(page, "admin", "fr");
  await page.goto("/fr/admin");
  await expect(page.getByText(fr.admin.queues.organizers)).toBeVisible();
  // On a phone the console's sections sit in the "Sections" menu.
  await page.getByRole("button", { name: fr.adminSidebar.sections }).click();
  await page
    .getByRole("navigation", { name: fr.navigation.adminLabel })
    .getByRole("link", { name: fr.navigation.organizers })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.admin.organizers.title);
  await expectNoAccessibilityViolations(page);
  await page.getByLabel(fr.admin.organizers.searchLabel).fill(name);
  await page.getByRole("button", { name: fr.admin.organizers.searchSubmit }).click();
  await expect(page).toHaveURL(/q=/);
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  const badge = (status: string) =>
    page.locator(`main [data-status="${status}"]`).filter({ visible: true });
  await expect(badge("pending")).toHaveText(fr.admin.status.pending);
  await expect(page.getByRole("link", { name: /Justificatif 1/ })).toHaveAttribute(
    "href",
    `/api/private-documents/${documentId}`,
  );
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await page.screenshot({ path: `${SCREENS}/fr-360-review.png`, fullPage: true });

  // Refusing is confirmed in a second step with its consequence; the empty reason is
  // refused before any request, and "Retour" leaves the step without deciding.
  await page.getByRole("button", { name: fr.admin.review.reject }).click();
  await expect(page.getByText(fr.admin.review.confirmStep.reject.consequence)).toBeVisible();
  const reason = page.getByLabel(fr.admin.review.decisionReason);
  await expect(reason).toBeFocused();
  await expect(async () => {
    await page.getByRole("button", { name: fr.admin.review.reject }).click();
    await expect(reason).toHaveAttribute("aria-invalid", "true", { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByText(fr.admin.review.reasonMissing)).toBeVisible();
  await page.getByRole("button", { name: fr.admin.review.cancelConfirm, exact: true }).click();
  await expect(reason).toHaveCount(0);
  expect(await readOrganizer(applicantEmail)).toMatchObject({ status: "pending" });

  await page.getByRole("button", { name: fr.admin.review.approve }).click();
  await expect(page.getByText(fr.admin.review.done)).toBeVisible();
  await expect(badge("approved")).toHaveText(fr.admin.status.approved);
  await expect(
    page.getByRole("list", { name: fr.admin.review.history }).getByText(fr.admin.audit.approved),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: fr.admin.review.suspend })).toBeVisible();
  expect(await readOrganizer(applicantEmail)).toMatchObject({ status: "approved" });

  // The organizer now gets the workspace.
  await applicant.goto("/fr/organizer");
  await expect(
    applicant.getByRole("navigation", { name: fr.navigation.organizerLabel }),
  ).toBeVisible();
  await applicantContext.close();

  // Arabic, right to left, at 360 px: the same review, now approved.
  await page.goto(page.url().replace("/fr/", "/ar/"));
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(badge("approved")).toHaveText(ar.admin.status.approved);
  await expect(page.getByRole("button", { name: ar.admin.review.suspend })).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await page.screenshot({ path: `${SCREENS}/ar-360-review.png`, fullPage: true });
  await page.goto("/ar/admin/organizers?status=approved");
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);
  await page.screenshot({ path: `${SCREENS}/ar-360-queue.png`, fullPage: true });
});

test("a participant cannot open the console or a private document", async ({ page }) => {
  await authenticate(page, "user", "fr");
  await page.goto("/fr/admin/organizers");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.errors.FORBIDDEN);
  const response = await page.request.get(`/api/private-documents/${randomUUID()}`, {
    maxRedirects: 0,
  });
  expect(response.status()).toBe(403);
  expect(response.headers()["cache-control"]).toContain("no-store");
});

test("the console works at desktop width in French", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const adminEmail = await authenticate(page, "admin", "fr");
  // This check owns a pending row regardless of the parallel approval journey.
  await seedOrganizer(adminEmail, "pending", {
    name: `Collectif bureau ${randomUUID().slice(0, 8)}`,
  });
  await page.goto("/fr/admin/organizers");
  await expect(page.getByRole("table")).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await page.screenshot({ path: `${SCREENS}/fr-1280-queue.png`, fullPage: true });
});
