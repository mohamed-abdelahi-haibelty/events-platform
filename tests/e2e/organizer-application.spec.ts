import { expect, type FileChooser, type Locator, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { deleteAssets, getAsset } from "../../src/lib/cloudinary/admin";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { chooseOption, SEEDED_CITY } from "./helpers/fields";
import { completeProfile, readOrganizer, seedOrganizer } from "./helpers/organizer";
import { emulateIphoneTab } from "./helpers/push";

/**
 * Real uploads to the development folder of the media account (credentials from
 * .env.local locally, repository secrets in CI). Every asset created here is deleted.
 */
function credentials() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET)
    throw new Error("The application journey needs the Cloudinary development credentials");
  return {
    cloudName: CLOUDINARY_CLOUD_NAME,
    apiKey: CLOUDINARY_API_KEY,
    apiSecret: CLOUDINARY_API_SECRET,
  };
}
const created: { publicId: string; type: "upload" | "authenticated" }[] = [];
test.afterAll(async () => {
  for (const type of ["upload", "authenticated"] as const) {
    const ids = created.filter((asset) => asset.type === type).map((asset) => asset.publicId);
    if (ids.length) await deleteAssets(credentials(), ids, type);
  }
});
function recordUploads(page: Page) {
  page.on("response", async (response) => {
    if (!/^https:\/\/api\.cloudinary\.com\/v1_1\/[a-z0-9]+\/image\/upload$/.test(response.url()))
      return;
    const body = (await response.json().catch(() => null)) as {
      public_id?: string;
      type?: string;
    } | null;
    if (body?.public_id)
      created.push({
        publicId: body.public_id,
        type: body.type === "authenticated" ? "authenticated" : "upload",
      });
  });
}

/** Retried until the file chooser opens, which also proves the form is hydrated. */
async function pick(page: Page, button: Locator, file: string) {
  let chooser: FileChooser | undefined;
  await expect(async () => {
    const opened = page.waitForEvent("filechooser", { timeout: 2_000 });
    await button.click();
    chooser = await opened;
  }).toPass({ timeout: 20_000 });
  await chooser?.setFiles(file);
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

test.beforeEach(async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("a participant applies from a phone with a logo and a document, then sees pending", async ({
  page,
  browserName,
}, info) => {
  const t = fr.organizerApplication;
  if (browserName === "webkit") await emulateIphoneTab(page);
  const email = await authenticate(page, "user", "fr");
  await completeProfile(email);
  recordUploads(page);

  // Entry point: the header menu.
  await page.goto("/fr/profil");
  await page.getByRole("button", { name: fr.navigation.menuLabel, exact: true }).click();
  await page.getByRole("link", { name: fr.navigation.publishEvent }).click();
  await expect(page).toHaveURL(/\/fr\/devenir-organisateur$/);
  // A fresh document: client navigation keeps the previous page (and its form) hidden.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.title);
  await expectNoAccessibilityViolations(page);

  // Step 1 refuses to continue with missing fields and keeps the user on it.
  await expect(async () => {
    await page.getByRole("button", { name: t.next }).click();
    await expect(page.getByLabel(t.name)).toBeFocused({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByLabel(t.name)).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel(t.name).fill("Collectif Nouakchott Culture");
  await chooseOption(page, page.getByLabel(t.organizationType), t.types.association);
  await chooseOption(page, page.getByLabel(t.city), SEEDED_CITY);
  await page.getByLabel(t.description).fill("Ateliers, concerts et rencontres pour les jeunes.");
  await page.getByLabel(t.website).fill("http://collectif.example");
  await page.getByRole("button", { name: t.next }).click();
  await expect(page.getByText(fr.validation.invalidUrl)).toBeVisible();
  await page.getByLabel(t.website).fill("https://collectif.example");
  await page.getByRole("button", { name: t.next }).click();
  await expect(page.getByLabel(t.contactEmail)).toBeVisible();
  await expect(page.getByLabel(t.name)).toBeHidden();

  // Step 2: logo, contact details, one PDF document, declaration.
  const logo = page.getByRole("group", { name: t.logo });
  await pick(
    page,
    logo.getByRole("button", { name: fr.media.uploader.choose }),
    "tests/e2e/fixtures/logo.png",
  );
  await expect(logo.getByRole("status")).toHaveText(fr.media.uploader.uploaded, {
    timeout: 45_000,
  });
  await page.getByLabel(t.contactEmail).fill("contact@collectif.example");
  await page.getByLabel(t.contactPhone).fill("22 12 34 56");
  const documents = page.getByRole("group", { name: t.documents });
  await pick(
    page,
    documents.getByRole("button", { name: fr.media.documents.add }),
    "tests/e2e/fixtures/document.pdf",
  );
  await expect(documents.getByText("document.pdf")).toBeVisible({ timeout: 45_000 });
  await expect(documents.getByText(fr.media.documents.addedBadge, { exact: true })).toBeVisible();
  await page.getByLabel(t.declaration).check();
  await noOverflow(page);
  const submit = page.getByRole("button", { name: t.submit });
  await expect(submit).toBeEnabled({ timeout: 30_000 });
  await submit.click();

  await expect(page).toHaveURL(/\/fr\/profil\/organisateur$/, { timeout: 30_000 });
  if (browserName === "webkit") {
    const offer = page.getByTestId("push-offer");
    await expect(offer.getByRole("heading", { name: fr.notifications.ios.title })).toBeVisible();
    await page.screenshot({ path: info.outputPath("fr-application-push-offer.png") });
    await offer.getByRole("button", { name: fr.notifications.sheet.notNow }).click();
  }
  await expect(page.getByRole("heading", { name: fr.organizerStatus.pending.title })).toBeVisible();
  await expect(page.getByText(fr.organizerStatus.pending.review)).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);

  // The document is kept with the application, privately.
  const stored = await readOrganizer(email);
  expect(stored).toMatchObject({ status: "pending", name: "Collectif Nouakchott Culture" });
  expect(stored?.documents).toHaveLength(1);
  const [publicId] = stored?.documents ?? [];
  expect(publicId).toMatch(/^dev\/private_document\//);
  const asset = await getAsset(credentials(), publicId ?? "", "authenticated");
  expect(asset).toMatchObject({ type: "authenticated", format: "pdf" });
  for (const path of ["upload", "authenticated", "private"])
    expect(
      (
        await fetch(
          `https://res.cloudinary.com/${credentials().cloudName}/image/${path}/${publicId}.pdf`,
        )
      ).status,
    ).toBeGreaterThanOrEqual(400);

  // A pending applicant has no organizer capability: the workspace shows the status only.
  await page.goto("/fr/organizer/settings");
  await expect(page.getByRole("heading", { name: fr.organizerStatus.pending.title })).toBeVisible();
  await expect(page.getByRole("navigation", { name: fr.navigation.organizerLabel })).toHaveCount(0);
  await expect(page.locator("form")).toHaveCount(0);
});

test("a rejected applicant reads the reason in Arabic, edits and resubmits", async ({
  page,
  browserName,
}, info) => {
  const t = ar.organizerApplication;
  if (browserName === "webkit") await emulateIphoneTab(page);
  const email = await authenticate(page, "user", "ar");
  await completeProfile(email);
  await seedOrganizer(email, "rejected", { decisionReason: "الوثيقة غير مقروءة." });

  await page.goto("/ar/profile/organizer");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(
    page.getByRole("heading", { name: ar.organizerStatus.rejected.title }),
  ).toBeVisible();
  await expect(page.getByText("الوثيقة غير مقروءة.")).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await noOverflow(page);

  await page.getByRole("link", { name: ar.organizerStatus.rejected.action }).click();
  await expect(page).toHaveURL(/\/ar\/become-organizer$/);
  await expect(page.getByLabel(t.name)).toHaveValue("Collectif Exemple");
  await page.getByLabel(t.name).fill("Collectif Exemple Nouakchott");
  await expect(async () => {
    await page.getByRole("button", { name: t.next }).click();
    await expect(page.getByLabel(t.contactEmail)).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(
    page.getByText(t.attachedDocument.replace("{number, number}", "1").replace("{format}", "PDF")),
  ).toBeVisible();
  await page.getByLabel(t.declaration).check();
  await noOverflow(page);
  const submit = page.getByRole("button", { name: t.submit });
  await expect(submit).toBeEnabled({ timeout: 30_000 });
  await submit.click();

  await expect(page).toHaveURL(/\/ar\/profile\/organizer$/, { timeout: 30_000 });
  if (browserName === "webkit") {
    const offer = page.getByTestId("push-offer");
    await expect(offer.getByRole("heading", { name: ar.notifications.ios.title })).toBeVisible();
    await page.screenshot({ path: info.outputPath("ar-application-push-offer.png") });
    await offer.getByRole("button", { name: ar.notifications.sheet.notNow }).click();
  }
  await expect(page.getByRole("heading", { name: ar.organizerStatus.pending.title })).toBeVisible();
  expect(await readOrganizer(email)).toMatchObject({
    status: "pending",
    name: "Collectif Exemple Nouakchott",
  });
});

test("an approved organizer gets the workspace and edits the public profile", async ({ page }) => {
  const email = await authenticate(page, "user", "fr");
  await seedOrganizer(email, "approved");

  await page.goto("/fr/profil/organisateur");
  await page.getByRole("link", { name: fr.organizerStatus.approved.action }).click();
  await expect(page).toHaveURL(/\/fr\/organizer\/events$/);
  await expect(page.getByRole("navigation", { name: fr.navigation.organizerLabel })).toBeVisible();
  await page
    .getByRole("navigation", { name: fr.navigation.organizerLabel })
    .getByRole("link", { name: fr.organizerSidebar.settings })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(/\/fr\/organizer\/settings$/);
  // The title of a request-time page arrives with the streamed metadata.
  await expect(page).toHaveTitle(new RegExp(fr.organizerSettings.title));
  await expectNoAccessibilityViolations(page);

  const name = page.getByLabel(fr.organizerApplication.name);
  await expect(async () => {
    await name.fill("Collectif Renommé");
    await page.getByRole("button", { name: fr.organizerSettings.save }).click();
    await expect(page.getByText(fr.organizerSettings.saved)).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  expect(await readOrganizer(email)).toMatchObject({
    status: "approved",
    name: "Collectif Renommé",
  });
  await noOverflow(page);
});
