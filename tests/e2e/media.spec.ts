import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { expect, type FileChooser, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { deleteAssets, getAsset, uploadFixedAsset } from "../../src/lib/cloudinary/admin";
import { signedPrivateUrl } from "../../src/lib/cloudinary/signature";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { insertRegistration, seedRegistrationEvent } from "./helpers/registrations";

/**
 * Real uploads to the development folder of the Cloudinary account (credentials from
 * .env.local locally, repository secrets in CI). Every asset created here is deleted.
 */
function credentials() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET)
    throw new Error("The media journeys need the Cloudinary development credentials");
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

const DELIVERY =
  /^https:\/\/res\.cloudinary\.com\/[a-z0-9]+\/image\/upload\/t_(cover_card|cover_page|cover_wide|cover_lqip|logo_small|logo_card)\/f_auto\/dev\/(event_cover|organizer_logo)\/[A-Za-z0-9_-]+$/;

function watchImages(page: Page) {
  const delivered: { url: string; type: string | undefined; status: number }[] = [];
  const optimized: string[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith("https://res.cloudinary.com/"))
      delivered.push({
        url: response.url(),
        type: response.headers()["content-type"],
        status: response.status(),
      });
  });
  // Every browser upload is recorded from Cloudinary's answer, so even a failed run cleans up.
  page.on("response", async (response) => {
    if (!/^https:\/\/api\.cloudinary\.com\/v1_1\/[a-z0-9]+\/image\/upload$/.test(response.url()))
      return;
    const publicId = ((await response.json().catch(() => null)) as { public_id?: string } | null)
      ?.public_id;
    if (publicId) created.push({ publicId, type: "upload" });
  });
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/_next/image")) optimized.push(request.url());
  });
  return { delivered, optimized };
}

async function verifiedId(page: Page, kind: string, previous?: string) {
  const check = page.getByTestId(`${kind}-check`);
  const pattern = new RegExp(`^verified (dev/${kind}/[A-Za-z0-9_-]+)$`);
  let publicId = "";
  await expect
    .poll(
      async () => {
        publicId = pattern.exec((await check.textContent()) ?? "")?.[1] ?? "";
        return publicId !== "" && publicId !== previous;
      },
      { timeout: 45_000 },
    )
    .toBe(true);
  return publicId;
}

/**
 * Picks a file through the visible button. Retried until the file chooser opens, which
 * also proves the page is hydrated (a change event before hydration would be lost).
 */
async function pickThroughButton(page: Page, button: ReturnType<Page["getByRole"]>, file: string) {
  let chooser: FileChooser | undefined;
  await expect(async () => {
    const opened = page.waitForEvent("filechooser", { timeout: 2_000 });
    await button.click();
    chooser = await opened;
  }).toPass({ timeout: 20_000 });
  await chooser?.setFiles(file);
}

test.beforeEach(async ({ page }) => {
  // Real uploads from loaded CI machines: longer than the 45 s verification wait.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 780 });
});

test("a cover is resized, uploaded from a phone, verified, replaced and removed", async ({
  page,
}) => {
  const t = fr.media.uploader;
  await authenticate(page, "user", "fr");
  const images = watchImages(page);
  await page.goto("/fr/dev/media");
  const cover = page.getByRole("group", { name: "Cover" });

  await pickThroughButton(
    page,
    cover.getByRole("button", { name: t.choose }),
    "tests/e2e/fixtures/large-photo.jpg",
  );
  const first = await verifiedId(page, "event_cover");
  await expect(cover.getByRole("status")).toHaveText(t.uploaded);
  const stored = await getAsset(credentials(), first, "upload");
  expect(stored).toMatchObject({
    format: "jpg",
    width: 1600,
    height: 1067,
    asset_folder: "dev/event_cover",
  });
  const preview = cover.getByRole("img", { name: t.previewAlt });
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
    .toBeGreaterThan(0);

  await pickThroughButton(
    page,
    cover.getByRole("button", { name: t.replace }),
    "tests/e2e/fixtures/large-photo.jpg",
  );
  await verifiedId(page, "event_cover", first);

  await cover.getByRole("button", { name: t.remove }).click();
  await expect(page.getByTestId("event_cover-check")).toHaveText("—");
  await expect(cover.getByRole("status")).toHaveText(t.removed);
  await expect(cover.getByRole("img")).toHaveCount(0);
  await expect(cover.getByRole("button", { name: t.choose })).toBeVisible();

  expect(images.optimized).toEqual([]);
  expect(images.delivered.length).toBeGreaterThan(0);
  for (const image of images.delivered) {
    expect(image.url).toMatch(DELIVERY);
    expect(image.status).toBe(200);
    // Content variants arrive in a modern format; the 24 px placeholder may be PNG.
    if (image.url.includes("/t_cover_lqip/")) expect(image.type).toMatch(/^image\//);
    else expect(image.type).toMatch(/^image\/(webp|avif|jxl)$/);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("a transparent square logo keeps contrast on the free card in Arabic and French", async ({
  page,
}, testInfo) => {
  await authenticate(page, "user", "ar");
  watchImages(page);
  await page.goto("/ar/dev/media");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const logo = page.getByRole("group", { name: "Logo" });
  await pickThroughButton(
    page,
    logo.getByRole("button", { name: ar.media.uploader.choose }),
    "tests/e2e/fixtures/logo.png",
  );
  const publicId = await verifiedId(page, "organizer_logo");
  await expect(logo.getByRole("status")).toHaveText(ar.media.uploader.uploaded);
  expect((await getAsset(credentials(), publicId, "upload"))?.format).toMatch(/^(webp|png)$/);
  await expect(logo.getByRole("button", { name: ar.media.uploader.replace })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  if (!process.env.BASE_URL) {
    const event = await seedRegistrationEvent({
      title: "Carte avec logo",
      organizerLogoPublicId: publicId,
    });
    const cardToken = await insertRegistration(event.id, { first: "مريم", last: "سال" });
    for (const path of [`/ar/cards/${cardToken}`, `/fr/carte/${cardToken}`]) {
      await page.goto(path);
      const card = page.getByTestId("registration-card");
      await expect(card).toContainText("HEC Événements");
      await expect(card).toContainText("Forum des études");
      const image = card.locator(".rc-organizer-logo-image img");
      await expect(image).toBeVisible();
      const plate = card.locator(".rc-organizer-logo-image");
      await expect(plate).toHaveCSS("background-color", "rgb(118, 118, 118)");
      await expect
        .poll(() =>
          image.evaluate((img: HTMLImageElement) => ({
            loaded: img.complete && img.naturalWidth > 0,
            square: img.naturalWidth === img.naturalHeight,
            source: img.currentSrc,
          })),
        )
        .toMatchObject({ loaded: true, square: true, source: expect.stringContaining(publicId) });
      if (testInfo.project.name === "mobile-chromium") {
        const screens = ".verify/custom-card-screens";
        await mkdir(screens, { recursive: true });
        const language = path.startsWith("/ar/") ? "ar" : "fr";
        for (const [tone, filter] of [
          ["dark", "brightness(0)"],
          ["light", "brightness(0) invert(1)"],
        ]) {
          await image.evaluate((element: HTMLImageElement, value) => {
            element.style.filter = value ?? "";
          }, filter);
          await card.screenshot({ path: `${screens}/${language}-logo-${tone}.png` });
        }
      }
    }
  }
});

test("only listed variants are generated (strict transformations)", async () => {
  const base = `https://res.cloudinary.com/${credentials().cloudName}/image/upload`;
  const sample = "dev/event_cover/seed-cover-1";
  expect((await fetch(`${base}/t_cover_card/f_auto/${sample}`)).status).toBe(200);
  const og = await fetch(`${base}/t_og_image/${sample}`);
  expect(og.headers.get("content-type")).toBe("image/jpeg");
  expect((await og.arrayBuffer()).byteLength).toBeLessThan(300_000);
  for (const unlisted of [
    `w_${1000 + Math.floor(Math.random() * 999)}`,
    "e_grayscale",
    "t_cover_card/w_2000",
  ])
    expect((await fetch(`${base}/${unlisted}/${sample}`)).status).toBeGreaterThanOrEqual(400);
});

test("a private document is reachable only through a short-lived signed link", async () => {
  const c = credentials();
  const asset = await uploadFixedAsset(
    c,
    new Blob([await readFile("tests/e2e/fixtures/document.pdf")], { type: "application/pdf" }),
    {
      asset_folder: "dev/private_document",
      public_id: `e2e-${randomUUID()}`,
      upload_preset: "private_document",
    },
  );
  created.push({ publicId: asset.public_id, type: "authenticated" });
  expect(asset).toMatchObject({ type: "authenticated", format: "pdf" });
  for (const path of ["authenticated", "upload", "private"])
    expect(
      (
        await fetch(
          `https://res.cloudinary.com/${c.cloudName}/image/${path}/${asset.public_id}.pdf`,
        )
      ).status,
    ).toBeGreaterThanOrEqual(400);
  const signed = await fetch(signedPrivateUrl(asset.public_id, "pdf", 60, { credentials: c }));
  expect(signed.status).toBe(200);
  expect(signed.headers.get("content-type")).toBe("application/pdf");
  const expired = signedPrivateUrl(asset.public_id, "pdf", 60, {
    credentials: c,
    now: new Date(Date.now() - 3_600_000),
  });
  expect((await fetch(expired)).status).toBeGreaterThanOrEqual(400);
});
