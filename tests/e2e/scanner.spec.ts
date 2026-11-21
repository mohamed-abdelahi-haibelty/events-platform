import { devices, expect, test, type Page } from "@playwright/test";

import { qrPng } from "../../src/lib/qr/qr-image";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { giveEventTo } from "./helpers/registrants";
import { insertRegistration, seedRegistrationEvent } from "./helpers/registrations";
import { waitForWorker } from "./helpers/pwa";

test.skip(Boolean(process.env.BASE_URL), "Local fixture journeys");
test.use({ viewport: { width: 360, height: 800 } });

async function fakeCamera(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, "BarcodeDetector", { value: undefined, configurable: true });
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) return;
    let frame: HTMLImageElement | null = null;
    const paint = () => {
      context.fillStyle = "white";
      context.fillRect(0, 0, 512, 512);
      if (frame) {
        context.imageSmoothingEnabled = false;
        context.drawImage(frame, 32, 32, 448, 448);
      }
    };
    window.addEventListener("scanner-test-frame", (event) => {
      const url = (event as CustomEvent<string | null>).detail;
      if (!url) {
        frame = null;
        paint();
        return;
      }
      const image = new Image();
      image.onload = () => {
        frame = image;
        paint();
      };
      image.src = url;
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          paint();
          const stream = canvas.captureStream(12);
          const timer = setInterval(paint, 80);
          window.addEventListener("pagehide", () => clearInterval(timer), { once: true });
          return stream;
        },
      },
    });
  });
}

async function showCode(page: Page, token: string | null) {
  const detail = token
    ? `data:image/png;base64,${Buffer.from(qrPng(token)).toString("base64")}`
    : null;
  await page.evaluate(
    (value) => window.dispatchEvent(new CustomEvent("scanner-test-frame", { detail: value })),
    detail,
  );
}

async function fitsPhone(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
}

test("an invited agent scans a valid, used and invalid card, and loses access on revocation", async ({
  page,
  browser,
  browserName,
  baseURL,
}, info) => {
  const locale = browserName === "webkit" ? "ar" : "fr";
  const messages = locale === "ar" ? ar : fr;
  const t = messages.scanner;
  const capture = async (screen: Page, name: string) => {
    if (process.env.HEC_SCAN_SCREENSHOTS === "1")
      await screen.screenshot({ path: info.outputPath(`${locale}-${name}.png`), fullPage: true });
  };
  const event = await seedRegistrationEvent({
    title: "Portes ouvertes scan",
    titleAr: "الأبواب المفتوحة",
    qrEnabled: true,
    startsInDays: 0,
  });
  const cardToken = await insertRegistration(event.id, { first: "Aïcha", last: "Ba" });
  await insertRegistration(event.id, { first: "Omar", last: "Mint Ahmed", phone: "+22246778899" });
  const cardPage = await page.context().newPage();
  await cardPage.goto(locale === "fr" ? `/fr/carte/${cardToken}` : `/ar/cards/${cardToken}`);
  const code = cardPage.getByTestId("card-qr");
  await expect(code).toHaveAttribute("data-token", /^v1\./);
  const token = await code.getAttribute("data-token");
  if (!token) throw new Error("The test card has no QR token");
  await cardPage.close();

  const owner = await authenticate(page, "user", locale);
  await giveEventTo(event.id, owner);
  const agentContext = await browser.newContext({
    ...devices[browserName === "webkit" ? "iPhone 14" : "Pixel 7"],
    baseURL: baseURL ?? "http://localhost:3000",
    serviceWorkers: "block",
    viewport: { width: 360, height: 800 },
  });
  try {
    const agent = await agentContext.newPage();
    await fakeCamera(agent);
    const email = await authenticate(agent, "user", locale);
    await page.goto(`/${locale}/organizer/events/${event.id}/options`);
    await fitsPhone(page);
    await capture(page, "options");
    await page.getByRole("link", { name: t.agents }).click();
    await expect(page.getByRole("heading", { level: 1, name: t.agents })).toBeVisible();
    await fitsPhone(page);
    await capture(page, "agents");
    await page.getByRole("textbox", { name: t.email }).fill(email);
    await page.getByRole("button", { name: t.invite }).click();
    const grant = page.getByRole("listitem").filter({ hasText: email });
    await expect(grant).toContainText(t.active);

    await agent.goto(locale === "fr" ? "/fr/profil" : "/ar/profile");
    const scanEntry = agent.getByRole("link", { name: messages.navigation.scan, exact: true });
    await expect(scanEntry).toBeVisible();
    await fitsPhone(agent);
    await capture(agent, "profile");
    const scanListNavigation = agent.waitForNavigation();
    await scanEntry.click();
    const listing = await scanListNavigation;
    expect(listing?.headers()["permissions-policy"]).toContain("camera=()");
    await expect(agent.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
    await fitsPhone(agent);
    await capture(agent, "events");
    const scanNavigation = agent.waitForNavigation();
    await agent.locator(`a[href="/${locale}/scan/${event.id}"]`).click();
    expect((await scanNavigation)?.headers()["permissions-policy"]).toContain("camera=(self)");
    await agent.getByRole("button", { name: t.cameraStart }).click();
    await expect(agent.getByText(t.aim, { exact: true })).toBeVisible();
    await fitsPhone(agent);
    await capture(agent, "camera");
    await showCode(agent, token);
    await expect(agent.getByRole("heading", { name: t.valid })).toBeVisible();
    await expect(agent.getByRole("main").getByRole("status")).toContainText("Aïcha Ba");
    await expect(agent.getByTestId("scan-present")).toHaveText(/^[1١]$/);
    await fitsPhone(agent);
    await capture(agent, "valid");
    await showCode(agent, null);
    await expect(agent.getByText(t.aim, { exact: true })).toBeVisible();

    await showCode(agent, token);
    await expect(agent.getByRole("heading", { name: t.alreadyUsed })).toBeVisible();
    await expect(agent.getByRole("main").getByRole("status")).toContainText(
      messages.checkIn.method.qr,
    );
    await fitsPhone(agent);
    await capture(agent, "used");
    await agent.getByRole("button", { name: t.next }).click();
    await showCode(agent, "a QR code from another application");
    await expect(agent.getByRole("heading", { name: t.invalid })).toBeVisible();
    await expect(agent.getByRole("main").getByRole("status")).toContainText(
      messages.errors.QR_INVALID,
    );
    await fitsPhone(agent);
    await capture(agent, "invalid");

    await agent.getByRole("link", { name: t.manualTab }).click();
    await agent.getByRole("searchbox", { name: messages.checkIn.search.label }).fill("46 77 88");
    const row = agent.getByTestId("check-in-candidate");
    await expect(row).toContainText("Omar Mint Ahmed");
    await row.getByRole("button", { name: messages.checkIn.row.validate }).click();
    await expect(row).toContainText(messages.checkIn.method.manual);
    await expect(row.getByRole("button", { name: messages.checkIn.row.undo })).toHaveCount(0);
    await fitsPhone(agent);
    await capture(agent, "manual");

    await grant.getByRole("button", { name: t.revoke }).click();
    await expect(grant).toContainText(t.revoked);
    await agent.goto(`/${locale}/scan`);
    await expect(agent.getByText(t.noEvents)).toBeVisible();
    await page.goto(`/${locale}/scan/${event.id}`);
    await expect(page.getByRole("button", { name: t.cameraStart })).toBeVisible();
  } finally {
    await agentContext.close();
  }
});

test.describe("offline scanner shell", () => {
  test.use({ serviceWorkers: "allow" });

  test("the worker opens a data-free reconnect screen at the event address", async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Worker offline emulation runs in Chromium");
    const event = await seedRegistrationEvent({
      title: "Scanner prive",
      qrEnabled: true,
      startsInDays: 0,
    });
    const owner = await authenticate(page);
    await giveEventTo(event.id, owner);
    const path = `/fr/scan/${event.id}`;
    await page.goto(path);
    await expect(page.getByRole("heading", { name: /Scanner prive/ })).toBeVisible();
    await waitForWorker(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("main").getByRole("status")).toContainText(fr.scanner.reconnecting);
    await expect(page.getByText(/Scanner prive/)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await context.setOffline(false);
    await expect(page.getByRole("heading", { name: /Scanner prive/ })).toBeVisible();
  });
});
