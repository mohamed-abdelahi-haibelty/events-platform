import { mkdir } from "node:fs/promises";

import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { deleteAssets } from "../../src/lib/cloudinary/admin";
import { authenticate } from "./helpers/auth";
import { chooseOption } from "./helpers/fields";
import { decodeQrScreenshot } from "./helpers/qr";
import { giveEventTo } from "./helpers/registrants";
import {
  completeProfile,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";

/**
 * The organizer's own artwork, end to end, with a real upload to the development
 * folder of the Cloudinary account. Every uploaded file is deleted afterwards.
 */
test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({ viewport: { width: 360, height: 800 } });

const TEMPLATE = "public/brand/card-template/gabarit-carte-portrait.png";
/** A 1 × 1 PNG: refused before anything is sent. */
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const screens = ".verify/card-artwork-screens";
const created: string[] = [];

test.afterAll(async () => {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!created.length || !CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET)
    return;
  await deleteAssets(
    {
      cloudName: CLOUDINARY_CLOUD_NAME,
      apiKey: CLOUDINARY_API_KEY,
      apiSecret: CLOUDINARY_API_SECRET,
    },
    created,
    "upload",
  );
});

function recordUploads(page: Page) {
  page.on("response", async (response) => {
    if (!/^https:\/\/api\.cloudinary\.com\/v1_1\/[a-z0-9]+\/image\/upload$/.test(response.url()))
      return;
    const publicId = ((await response.json().catch(() => null)) as { public_id?: string } | null)
      ?.public_id;
    if (publicId) created.push(publicId);
  });
}

const card = (page: Page) => page.getByTestId("registration-card");

test("an organizer's artwork becomes the participants' card after HEC and approval", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const chromium = testInfo.project.name === "mobile-chromium";
  const label = `Affiche maison ${testInfo.project.name}`;
  const event = await seedRegistrationEvent({
    title: label,
    titleAr: "ملصق الدار",
    organizerName: `Atelier ${testInfo.project.name}`,
    qrEnabled: true,
    customCardEnabled: true,
  });
  const options = { viewport: { width: 360, height: 800 }, serviceWorkers: "block" as const };
  const adminContext = await browser.newContext(options);
  const organizerContext = await browser.newContext(options);
  const admin = await adminContext.newPage();
  const organizer = await organizerContext.newPage();
  recordUploads(organizer);
  const [organizerEmail, participant] = await Promise.all([
    authenticate(organizer, "user", "fr"),
    authenticate(page, "user", "fr"),
    authenticate(admin, "admin", "fr"),
  ]);
  await Promise.all([giveEventTo(event.id, organizerEmail), completeProfile(participant)]);
  const token = await insertRegistration(
    event.id,
    { first: "Sara", last: "Al Harbi" },
    "confirmed",
    participant,
  );

  async function review(target: Page, name: string) {
    expect(await target.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    if (chromium) {
      await mkdir(screens, { recursive: true });
      await target.screenshot({ path: `${screens}/${name}.png`, fullPage: true });
    }
  }

  // 1. The template downloads.
  await organizer.goto(`/fr/organizer/events/${event.id}/options`);
  await organizer.getByRole("link", { name: "Concevoir ma carte" }).click();
  await expect(organizer.getByTestId("card-steps").locator("[aria-current=step]")).toContainText(
    "Votre design",
  );
  const download = organizer.getByRole("link", { name: "Portrait · PNG" });
  const templateResponse = await organizer.request.get((await download.getAttribute("href")) ?? "");
  expect(templateResponse.status()).toBe(200);
  expect(templateResponse.headers()["content-type"]).toContain("image/png");

  // 2. A file that does not match is refused before anything is sent.
  const pick = organizer.getByTestId("artwork-pick");
  await pick.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: TINY_PNG });
  const refused = organizer.getByTestId("artwork-refused");
  await expect(refused).toContainText("Ce fichier ne convient pas");
  await expect(refused).toContainText("1 × 1 px");
  expect(created).toHaveLength(0);
  await review(organizer, "fr-refused");
  await refused.getByRole("button", { name: "Choisir un autre fichier" }).click();

  // 3. The template itself passes, uploads at print size and previews under the plate.
  await organizer.getByTestId("artwork-pick").setInputFiles(TEMPLATE);
  await expect(organizer.getByTestId("artwork-file")).toContainText("1311 × 1819 px", {
    timeout: 60_000,
  });
  const preview = organizer.getByTestId("artwork-preview");
  await expect(preview.getByTestId("card-plate")).toBeVisible();
  await expect(preview.getByTestId("artwork-guides")).toBeVisible();
  await review(organizer, "fr-preview");
  for (const name of [
    "Aucun texte important dans la zone réservée",
    "Pas de QR, de code-barres ni de faux nom dans le visuel",
    "J’ai les droits sur les images et les logos utilisés",
  ])
    await organizer.getByText(name).click();
  await organizer.getByRole("button", { name: "Envoyer à HEC pour validation" }).click();
  await expect(organizer.getByRole("status").filter({ hasText: "Envoyé à HEC" })).toBeVisible();
  // The form refreshes the page after sending; navigating before the refresh has landed
  // gets the navigation interrupted (WebKit). Wait for the refreshed step first.
  await expect(organizer.getByTestId("card-steps").locator("[aria-current=step]")).toContainText(
    "Vérification",
  );
  await organizer.goto(`/ar/organizer/events/${event.id}/card`);
  await expect(organizer.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(organizer.getByTestId("card-steps").locator("[aria-current=step]")).toContainText(
    "التحقق",
  );
  await review(organizer, "ar-submitted");

  // 4. HEC turns it into a template and sends it to the organizer.
  await admin.goto("/fr/admin/templates");
  const request = admin.getByTestId("artwork-requests").getByRole("listitem").filter({
    hasText: label,
  });
  await expect(request).toContainText("1311 × 1819 px");
  await request.getByRole("button", { name: "Créer le modèle depuis ce visuel" }).click();
  await expect(admin).toHaveURL(/edit=[0-9a-f-]+/);
  await expect(
    admin.getByTestId("template-preview").getByTestId("card-plate").first(),
  ).toBeVisible();
  await chooseOption(
    admin,
    admin.getByRole("combobox", { name: "Événement", exact: true }),
    new RegExp(label),
  );
  await admin
    .getByRole("button", { name: "Envoyer le brouillon enregistré pour validation" })
    .click();
  await expect(
    admin.getByRole("status").filter({ hasText: "En attente de l’approbation" }),
  ).toBeVisible();

  // 5. The organizer approves it, as for every custom template.
  await organizer.goto(`/fr/organizer/events/${event.id}/card-template`);
  await expect(card(organizer)).toHaveAttribute("data-layout", "artwork_plate");
  const approve = organizer.getByRole("button", { name: "Approuver le modèle" });
  await expect(async () => {
    if (await approve.isVisible()) await approve.click();
    await expect(
      organizer.getByText("Ce modèle est utilisé sur les cartes des participants."),
    ).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await organizer.goto(`/fr/organizer/events/${event.id}/card`);
  await expect(organizer.getByTestId("card-steps").locator("[aria-current=step]")).toContainText(
    "En ligne",
  );

  // 6. The participant's card: artwork, fixed plate, no Events.mr logo, QR decodes on screen and paper.
  for (const [path, locale] of [
    [`/fr/carte/${token}`, "fr"],
    [`/ar/cards/${token}`, "ar"],
  ] as const) {
    await page.emulateMedia({ media: "screen" });
    await page.goto(path);
    await expect(card(page)).toHaveAttribute("data-layout", "artwork_plate");
    await expect(card(page)).not.toContainText("Events.mr");
    await expect(card(page).getByTestId("card-artwork").locator("img")).toHaveAttribute(
      "src",
      /t_card_art_screen\/f_auto\/dev\/card_artwork\//,
    );
    const plate = page.getByTestId("card-plate");
    await expect(plate).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    await expect(plate).toContainText("Sara");
    const qr = page.getByTestId("card-qr");
    expect(await decodeQrScreenshot(page, qr)).toBe(await qr.getAttribute("data-token"));
    await review(page, `${locale}-participant`);
    // Paper: the A4 page is wider than a phone screen.
    await page.setViewportSize({ width: 800, height: 1200 });
    await page.emulateMedia({ media: "print" });
    expect(await decodeQrScreenshot(page, qr)).toBe(await qr.getAttribute("data-token"));
    await page.setViewportSize({ width: 360, height: 800 });
  }
  await adminContext.close();
  await organizerContext.close();
});
