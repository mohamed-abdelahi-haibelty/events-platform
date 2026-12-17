import { devices, expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";
import { OFFLINE_DB_NAME } from "../../src/lib/pwa/idb";

import { qrPng } from "../../src/lib/qr/qr-image";
import ar from "../../src/messages/ar.json";
import fr from "../../src/messages/fr.json";
import { authenticate } from "./helpers/auth";
import { giveEventTo } from "./helpers/registrants";
import {
  cancelRegistrationFixture,
  insertRegistration,
  seedRegistrationEvent,
} from "./helpers/registrations";
import { emulateIphoneTab } from "./helpers/push";
import { waitForWorker } from "./helpers/pwa";
import { decodeQrScreenshot } from "./helpers/qr";
import { CACHE_NAMES } from "../../src/lib/pwa/protocol";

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
    // Frames are read from the painted canvas, not through the video pipeline. On a busy
    // CI runner WebKit's canvas capture stops delivering new frames while the video keeps
    // playing, so the feed stayed on a blank frame. The stream still drives the <video>
    // (playing, size, readyState); every pixel read of that video (the scanner's decoder
    // and the test's own check) gets the canvas, which is what the camera "sees".
    const streams = new WeakSet<MediaStream>();
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (
      this: CanvasRenderingContext2D,
      image: CanvasImageSource,
      ...rest: number[]
    ) {
      const source =
        image instanceof HTMLVideoElement &&
        image.srcObject instanceof MediaStream &&
        streams.has(image.srcObject)
          ? canvas
          : image;
      return Reflect.apply(drawImage, this, [source, ...rest]);
    } as typeof drawImage;
    window.addEventListener("scanner-test-frame", (event) => {
      const url = (event as CustomEvent<string | null>).detail;
      if (!url) {
        frame = null;
        paint();
        return;
      }
      const image = new Image();
      // showCode waits for this: the code is on the camera canvas before any assertion.
      Reflect.set(
        window,
        "scannerTestFrame",
        new Promise<void>((resolve) => {
          image.onload = () => {
            frame = image;
            paint();
            resolve();
          };
        }),
      );
      image.src = url;
    });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          const stream = canvas.captureStream(12);
          streams.add(stream);
          paint();
          const timer = setInterval(paint, 80);
          window.addEventListener("pagehide", () => clearInterval(timer), { once: true });
          return stream;
        },
      },
    });
  });
}

/**
 * Holds a code (or nothing) in front of the fake camera. The scanner is the agent's
 * foreground screen (a background tab gets throttled timers and camera frames).
 * Resolves once the scanner's camera feed itself shows the code (or a blank frame), so
 * a following assertion waits only on the scanner, never on the fake camera.
 */
async function showCode(page: Page, token: string | null) {
  const detail = token
    ? `data:image/png;base64,${Buffer.from(qrPng(token)).toString("base64")}`
    : null;
  await page.bringToFront();
  await page.evaluate(async (value) => {
    window.dispatchEvent(new CustomEvent("scanner-test-frame", { detail: value }));
    if (value) await Reflect.get(window, "scannerTestFrame");
  }, detail);
  try {
    await expect.poll(() => cameraShowsCode(page)).toBe(detail !== null);
  } catch (error) {
    // Names the feed's state, so a stalled fake camera is told apart from a paused video.
    const feed = await page.evaluate(() => {
      const video = document.querySelector("video");
      const track = (video?.srcObject as MediaStream | null)?.getVideoTracks()[0];
      return video
        ? {
            readyState: video.readyState,
            paused: video.paused,
            currentTime: video.currentTime,
            size: `${video.videoWidth}x${video.videoHeight}`,
            track: track ? { state: track.readyState, muted: track.muted } : null,
            visibility: document.visibilityState,
          }
        : null;
    });
    throw new Error(`The camera feed does not show the held frame: ${JSON.stringify(feed)}`, {
      cause: error,
    });
  }
}

/** Whether the scanner's video currently shows dark modules (a code) or only white. */
function cameraShowsCode(page: Page) {
  return page.evaluate(() => {
    const video = document.querySelector("video");
    if (!video || video.readyState < 2) return false;
    const sample = document.createElement("canvas");
    sample.width = sample.height = 64;
    const context = sample.getContext("2d");
    if (!context) return false;
    context.drawImage(video, 0, 0, 64, 64);
    const { data } = context.getImageData(0, 0, 64, 64);
    for (let index = 0; index < data.length; index += 4) if ((data[index] ?? 255) < 96) return true;
    return false;
  });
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
  if (browserName === "webkit") await emulateIphoneTab(agentContext);
  try {
    const agent = await agentContext.newPage();
    await fakeCamera(agent);
    const email = await authenticate(agent, "user", locale);
    await page.goto(`/${locale}/organizer/events/${event.id}/options`);
    await fitsPhone(page);
    await capture(page, "options");
    await page.getByRole("link", { name: messages.options.active.agents }).click();
    await expect(page.getByRole("heading", { level: 1, name: t.agents })).toBeVisible();
    await fitsPhone(page);
    await capture(page, "agents");
    await page.getByRole("textbox", { name: t.email }).fill(email);
    await page.getByRole("button", { name: t.invite }).click();
    const grant = page.getByRole("listitem").filter({ hasText: email });
    await expect(grant).toContainText(t.active);
    await expect(page.getByText(t.inviteSent)).toBeVisible();
    const pendingEmail = `pending-${browserName}-${Date.now()}@example.test`;
    await page.getByRole("textbox", { name: t.email }).fill(pendingEmail);
    await page.getByRole("button", { name: t.invite }).click();
    const pendingGrant = page.getByRole("listitem").filter({ hasText: pendingEmail });
    await expect(pendingGrant).toContainText(t.invited);
    await pendingGrant.getByRole("button", { name: t.resend }).click();
    await expect(page.getByText(t.resent)).toBeVisible();
    const agents = page.getByRole("list").filter({ has: pendingGrant });
    await expect(agents.getByRole("listitem").first()).toContainText(email);
    await fitsPhone(page);
    await capture(page, "agents-list");
    const settings = messages.notifications.settings;
    await agent.goto(locale === "fr" ? "/fr/profil/notifications" : "/ar/profile/notifications");
    const invitations = agent.getByRole("switch", { name: new RegExp(settings.scanInvite) });
    await expect(agent.getByRole("switch")).toHaveCount(6);
    await expect(invitations).toBeChecked();
    await fitsPhone(agent);
    await capture(agent, "notification-settings");
    await invitations.click();
    await agent.getByRole("button", { name: settings.save }).click();
    await expect(agent.getByText(settings.saved)).toBeVisible();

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
    if (browserName === "webkit") {
      const offer = agent.getByTestId("push-offer");
      await expect(
        offer.getByRole("heading", { name: messages.notifications.ios.title }),
      ).toBeVisible();
      await capture(agent, "push-offer");
      await offer.getByRole("button", { name: messages.notifications.sheet.notNow }).click();
    }
    await expect(agent.getByRole("button", { name: t.cameraStart })).toBeEnabled();
    await capture(agent, "scanner-start");
    await agent.getByRole("button", { name: t.cameraStart }).click();
    await expect(agent.getByText(t.aim, { exact: true })).toBeVisible();
    await fitsPhone(agent);
    await capture(agent, "camera");
    await showCode(agent, token);
    await expect(agent.getByRole("heading", { name: t.valid })).toBeVisible();
    await expect(agent.getByTestId("scan-result")).toContainText("Aïcha Ba");
    await expect(agent.getByTestId("scan-present")).toHaveText(/^[1١]$/);
    await fitsPhone(agent);
    await capture(agent, "valid");
    await showCode(agent, null);
    await expect(agent.getByText(t.aim, { exact: true })).toBeVisible();

    await showCode(agent, token);
    await expect(agent.getByRole("heading", { name: t.alreadyUsed })).toBeVisible();
    await expect(agent.getByTestId("scan-result")).toContainText(messages.checkIn.method.qr);
    await expect(agent.getByTestId("scan-result")).toContainText("Aïcha Ba");
    await fitsPhone(agent);
    await capture(agent, "used");
    await agent.getByRole("button", { name: t.next }).click();
    await showCode(agent, "a QR code from another application");
    await expect(agent.getByRole("heading", { name: t.invalid })).toBeVisible();
    await expect(agent.getByTestId("scan-result")).toContainText(messages.errors.QR_INVALID);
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
    await expect(page.getByRole("dialog")).toBeVisible();
    await capture(page, "revoke-dialog");
    await page.getByRole("dialog").getByRole("button", { name: t.revokeConfirm }).click();
    await expect(grant).toContainText(t.revoked);
    await agent.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(agent.getByText(t.offlineAccess)).toBeVisible();
    await expect.poll(() => scannerStoreCount(agent, "manifest")).toBe(0);
    await agent.goto(`/${locale}/scan`);
    await expect(agent.getByText(t.noEvents)).toBeVisible();
    await page.goto(`/${locale}/scan/${event.id}`);
    await expect(page.getByRole("button", { name: t.cameraStart })).toBeVisible();
  } finally {
    await agentContext.close();
  }
});

async function scannerStoreCount(page: Page, store: "manifest" | "queue") {
  return page.evaluate(
    ({ name, store }) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const count = db.transaction(store).objectStore(store).count();
          count.onerror = () => reject(count.error);
          count.onsuccess = () => resolve(count.result);
          db.close();
        };
      }),
    { name: OFFLINE_DB_NAME, store },
  );
}

async function cardCode(page: Page, cardToken: string) {
  const html = await (await page.request.get(`/fr/carte/${cardToken}`)).text();
  const token = /data-token="(v1\.[^"]+)"/.exec(html)?.[1];
  if (!token) throw new Error("The test card has no QR token");
  return token;
}

test.describe("participant card after a scan", () => {
  test.use({ serviceWorkers: "allow" });

  test("the account and card pick up the stamp and the enlarged QR still scans", async ({
    page,
    context,
    browser,
    browserName,
    baseURL,
  }, info) => {
    const offlineSupported = browserName === "chromium";
    const locale = offlineSupported ? "fr" : "ar";
    const messages = locale === "fr" ? fr : ar;
    const label = messages.cardPage.checkedIn.label;
    const accountPath = locale === "fr" ? "/fr/inscriptions" : "/ar/registrations";
    const event = await seedRegistrationEvent({
      title: "Portes ouvertes cartes",
      titleAr: "بطاقات الأبواب المفتوحة",
      qrEnabled: true,
      startsInDays: 0,
    });
    const email = await authenticate(page, "user", locale);
    await giveEventTo(event.id, email);
    const cardToken = await insertRegistration(
      event.id,
      { first: "Aïcha", last: "Ba" },
      "confirmed",
      email,
    );
    const cardPath = locale === "fr" ? `/fr/carte/${cardToken}` : `/ar/cards/${cardToken}`;
    if (offlineSupported) {
      await page.goto("/fr");
      await waitForWorker(page);
    }
    const participant = await context.newPage();
    if (!offlineSupported) await participant.emulateMedia({ reducedMotion: "reduce" });
    await participant.addInitScript(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        if (this.classList.contains("rc-stamp")) this.setAttribute("data-test-stamp-animation", "");
        return animate.apply(this, args);
      };
    });
    await participant.goto(cardPath);
    const card = participant.getByTestId("registration-card");
    const ticket = card.getByTestId("check-in-stamp");
    await expect(card).toHaveAttribute("data-state", "valid");
    if (offlineSupported) {
      await waitForWorker(participant);
      await expect(participant.getByTestId("card-offline-status")).toBeVisible();
    }
    const token = await card.getByTestId("card-qr").getAttribute("data-token");
    if (!token) throw new Error("The test card has no QR token");

    // The door agent's phone: its own browser context, signed in to the same account.
    // Sharing one context with the participant's card tab left WebKit's camera feed on its
    // first frame (CI), so the scan never happened. Two devices, as at a real door.
    const scannerContext = await browser.newContext({
      ...devices[browserName === "webkit" ? "iPhone 14" : "Pixel 7"],
      baseURL: baseURL ?? "http://localhost:3000",
      viewport: { width: 360, height: 800 },
      serviceWorkers: "allow",
      storageState: await context.storageState(),
    });
    const scanner = await scannerContext.newPage();
    try {
      await fakeCamera(scanner);
      await scanner.goto(`/${locale}/scan/${event.id}`);
      await expect(scanner.getByTestId("scan-ready")).toBeVisible();
      await scanner.getByRole("button", { name: messages.scanner.cameraStart }).click();
      await expect(scanner.getByText(messages.scanner.aim, { exact: true })).toBeVisible();
      await showCode(scanner, token);
      await expect(scanner.getByRole("heading", { name: messages.scanner.valid })).toBeVisible();
      await expect.poll(() => scannerStoreCount(scanner, "queue")).toBe(0);
      await showCode(scanner, null);

      await participant.goto(accountPath);
      const accountStamp = participant.getByTestId("my-events").getByTestId("check-in-stamp");
      await expect(accountStamp).toBeVisible();
      await expect(accountStamp).toContainText(label);
      const instant = await accountStamp.locator("time").getAttribute("datetime");
      expect(instant).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
      await expect(accountStamp.locator("time")).toHaveText(/\d.+ · \d{2}:\d{2}/);
      await fitsPhone(participant);
      await participant.screenshot({
        path: info.outputPath(`${locale}-account.png`),
        animations: "disabled",
        fullPage: true,
      });
      if (offlineSupported) {
        await expect
          .poll(() =>
            participant.evaluate(
              async ({ cacheName, path }) => {
                const response = await (await caches.open(cacheName)).match(path);
                return (await response?.text())?.includes('data-state="checked_in"') ?? false;
              },
              { cacheName: CACHE_NAMES.user, path: cardPath },
            ),
          )
          .toBe(true);
      }

      await participant.goto(cardPath);
      await expect(card).toHaveAttribute("data-state", "checked_in");
      await expect(ticket).toBeVisible();
      await expect(ticket).toContainText(label);
      await expect(ticket.locator("time")).toHaveAttribute("datetime", instant ?? "");
      await expect(card.getByTestId("card-qr")).toHaveCSS("opacity", "0.18");
      const animatedStamp = card.locator("[data-test-stamp-animation]");
      if (offlineSupported) {
        await expect(animatedStamp).toHaveCount(1);
        await expect
          .poll(() => animatedStamp.evaluate((node) => node.getAnimations().length))
          .toBe(0);
      }
      await fitsPhone(participant);
      await participant.screenshot({
        path: info.outputPath(`${locale}-card.png`),
        animations: "disabled",
        fullPage: true,
      });

      await participant.getByRole("button", { name: messages.cardPage.enlarge }).click();
      const fullscreen = participant.getByTestId("qr-fullscreen");
      await expect(fullscreen.getByTestId("check-in-stamp")).toContainText(label);
      const rescanned = await decodeQrScreenshot(participant, fullscreen.getByTestId("qr-plate"));
      expect(rescanned).toBe(token);
      await fitsPhone(participant);
      await participant.screenshot({
        path: info.outputPath(`${locale}-enlarged.png`),
        animations: "disabled",
      });
      await expect(scanner.getByText(messages.scanner.aim, { exact: true })).toBeVisible();
      await showCode(scanner, rescanned);
      await expect(
        scanner.getByRole("heading", { name: messages.scanner.alreadyUsed }),
      ).toBeVisible();

      if (offlineSupported) {
        await context.setOffline(true);
        await participant.goto(accountPath);
        const offlineList = participant.getByTestId("my-cards");
        await expect(offlineList.getByTestId("check-in-stamp")).toBeVisible();
        await expect(offlineList.getByTestId("check-in-stamp")).toContainText(label);
        await participant.screenshot({
          path: info.outputPath("fr-offline-account.png"),
          fullPage: true,
        });
        await offlineList.getByRole("link").click();
        await expect(participant).toHaveURL(cardPath);
        await expect(ticket).toContainText(label);
        await expect(ticket.locator("time")).toHaveAttribute("datetime", instant ?? "");
        await participant.getByRole("button", { name: messages.cardPage.enlarge }).click();
        await expect(fullscreen.getByTestId("check-in-stamp")).toContainText(label);
      }
      await expect(animatedStamp).toHaveCount(0);
    } finally {
      await scannerContext.close();
    }
  });
});

test.describe("offline scanner shell", () => {
  test.use({ serviceWorkers: "allow" });

  test("offline QR decisions survive a reload and sync once when the connection returns", async ({
    page,
    context,
    browserName,
  }, info) => {
    test.skip(browserName !== "chromium", "Worker offline emulation runs in Chromium");
    const event = await seedRegistrationEvent({
      title: "Scanner prive",
      titleAr: "ماسح الفعالية",
      qrEnabled: true,
      startsInDays: 0,
    });
    const person = await insertRegistration(event.id, { first: "Aïcha", last: "Ba" });
    await insertRegistration(event.id, { first: "Omar", last: "Mint Ahmed" });
    const token = await cardCode(page, person);
    const owner = await authenticate(page);
    await giveEventTo(event.id, owner);
    await fakeCamera(page);
    const path = `/fr/scan/${event.id}`;
    await page.goto(path);
    await expect(page.getByTestId("scan-ready")).toBeVisible();
    await waitForWorker(page);
    await page.getByRole("button", { name: fr.scanner.cameraStart }).click();
    await expect(page.getByText(fr.scanner.aim, { exact: true })).toBeVisible();

    const lateCard = await insertRegistration(event.id, { first: "Mariem", last: "Ba" });
    const lateToken = await cardCode(page, lateCard);
    await context.setOffline(true);
    await expect(page.getByTestId("scan-connection")).toHaveText(fr.scanner.offline);
    const start = performance.now();
    await showCode(page, token);
    await expect(page.getByRole("heading", { name: fr.scanner.valid })).toBeVisible();
    expect(performance.now() - start).toBeLessThan(1000);
    await expect(page.getByTestId("scan-queue-count")).toContainText("1 scan");
    await showCode(page, null);
    await expect(page.getByText(fr.scanner.aim, { exact: true })).toBeVisible();

    await showCode(page, token);
    await expect(page.getByRole("heading", { name: fr.scanner.alreadyUsed })).toBeVisible();
    await page.getByRole("button", { name: fr.scanner.next }).click();
    await showCode(page, "not a card token");
    await expect(page.getByTestId("scan-result")).toContainText(fr.errors.QR_INVALID);

    page.on("dialog", (dialog) => void dialog.accept());
    await page.reload();
    await expect(page.getByTestId("scan-queue-count")).toContainText("1 scan");
    await expect(page.getByText(/Scanner prive/)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    expect(await scannerStoreCount(page, "queue")).toBe(1);
    await fitsPhone(page);
    if (process.env.HEC_SCAN_SCREENSHOTS === "1")
      await page.screenshot({ path: info.outputPath("fr-offline.png"), fullPage: true });

    const arabicPath = `/ar/scan/${event.id}`;
    const offlineResponse = await page.goto(arabicPath);
    expect(offlineResponse?.headers()["permissions-policy"]).toContain("camera=(self)");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByTestId("scan-connection")).toHaveText(ar.scanner.offline);
    await page.getByRole("button", { name: ar.scanner.cameraStart }).click();
    await expect(page.getByText(ar.scanner.aim, { exact: true })).toBeVisible();
    await showCode(page, token);
    await expect(page.getByRole("heading", { name: ar.scanner.alreadyUsed })).toBeVisible();
    await page.getByRole("button", { name: ar.scanner.next }).click();
    await showCode(page, lateToken);
    await expect(page.getByRole("heading", { name: ar.scanner.validProvisional })).toBeVisible();
    await cancelRegistrationFixture(lateCard);

    await page.getByRole("button", { name: ar.scanner.manualTab }).click();
    await page.getByRole("searchbox", { name: ar.scanner.manualName }).fill("Omar");
    await expect(page.getByText("Omar Mint Ahmed", { exact: true })).toBeVisible();
    await fitsPhone(page);
    if (process.env.HEC_SCAN_SCREENSHOTS === "1")
      await page.screenshot({ path: info.outputPath("ar-offline-search.png"), fullPage: true });
    await page.getByRole("button", { name: ar.scanner.manualValidate }).click();
    await expect(page.getByRole("heading", { name: ar.scanner.valid })).toBeVisible();
    expect(await scannerStoreCount(page, "queue")).toBe(3);

    await context.setOffline(false);
    await expect(page.getByTestId("scan-connection")).toHaveText(ar.scanner.online);
    await expect(page.getByTestId("scan-rejections")).toContainText(
      ar.errors.REGISTRATION_CANCELLED,
    );
    await expect.poll(() => scannerStoreCount(page, "queue")).toBe(1);
    await expect(page.getByTestId("scan-queue-count")).toHaveText(
      "لا توجد عمليات مسح بانتظار المزامنة",
    );
    await fitsPhone(page);
    await page.goto(path);
    await expect(page.getByTestId("scan-present")).toHaveText("2");
    const manifest = await (await page.request.get(`/api/scan/${event.id}/manifest`)).json();
    expect(manifest.registrations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Aïcha Ba",
          used: [expect.objectContaining({ method: "qr" })],
        }),
        expect.objectContaining({
          name: "Omar Mint Ahmed",
          used: [expect.objectContaining({ method: "manual" })],
        }),
      ]),
    );
    await context.setOffline(true);
    await page.clock.setFixedTime(Date.now() + 72 * 60 * 60 * 1000);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect.poll(() => scannerStoreCount(page, "manifest")).toBe(0);
    await expect(page.getByRole("button", { name: fr.scanner.cameraStart })).toBeDisabled();
    expect(await scannerStoreCount(page, "queue")).toBe(1);
  });
});
