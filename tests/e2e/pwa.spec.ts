import { readFile, writeFile } from "node:fs/promises";

import { expect, type Page } from "@playwright/test";
import { test } from "./helpers/security-fixture";

import { OFFLINE_DB_NAME } from "../../src/lib/pwa/idb";
import { EVENT_PAGE_FIXTURES as F } from "../helpers/event-page-fixtures";
import { authenticate } from "./helpers/auth";
import { completeOnboarding } from "./helpers/profile";
import { expectNoAccessibilityViolations } from "./helpers/axe";
import { expectInstallable, waitForWorker } from "./helpers/pwa";

const EVENT = `/fr/evenements/${F.main.slug}`;
const USER_CACHE = "hec-user-v1";
const WORKER_FILE = "public/sw.js";

test.describe("installable app", () => {
  test("the home page meets Chrome's installability criteria", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Installability is reported by Chromium only");
    await page.goto("/fr");
    await expectInstallable(page);
  });

  test("iOS reads the touch icon, home-screen title and theme colour", async ({ page }) => {
    await page.goto("/ar");
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      "href",
      /apple-icon/,
    );
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
      "content",
      "فعاليات HEC",
    );
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#efeee9");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest",
    );
  });
});

test.describe("offline page", () => {
  test.use({ viewport: { width: 360, height: 800 } });

  for (const [path, title, retry] of [
    ["/fr/hors-connexion", "Vous êtes hors connexion", "Réessayer"],
    ["/ar/offline", "أنت غير متصل بالإنترنت", "إعادة المحاولة"],
  ] as const) {
    test(`${path} lists what works offline, accessibly, at 360 px`, async ({
      page,
      browserName,
    }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);
      await expect(page.getByRole("link", { name: retry })).toBeVisible();
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        360,
      );
      // The bottom bar fades in; audit colours once it has settled.
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map((animation) => animation.finished)),
      );
      await expectNoAccessibilityViolations(page);
      await page.screenshot({
        path: `test-results/pwa-offline-${path.split("/")[1]}-${browserName}.png`,
        fullPage: true,
      });
    });
  }
});

/** Waits until the worker registered after load controls the page. */
/** After hydration, with no network, the page has not fallen back to the error view. */
async function expectHydratedOffline(page: Page, title: string) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
}

async function cachedUrls(page: Page) {
  return page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      urls.push(...(await cache.keys()).map((request) => new URL(request.url).pathname));
    }
    return urls;
  });
}

test.describe("service worker", () => {
  test.use({ serviceWorkers: "allow" });
  test.skip(({ browserName }) => browserName !== "chromium", "Offline journeys run in Chromium");

  test("visited public pages stay readable offline; everything else shows the offline page", async ({
    page,
    context,
  }) => {
    await page.goto("/fr");
    await waitForWorker(page);
    await page.goto(EVENT);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(F.main.title);
    expect(await page.evaluate(() => fetch("/api/health").then((r) => r.status))).toBe(200);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(F.main.title);
    await expect(page.getByText("Version enregistrée")).toBeVisible();

    // Never visited: the translated offline page, at the address asked for.
    await page.goto("/fr/a-propos");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vous êtes hors connexion");
    await expect(page).toHaveURL(/\/fr\/a-propos$/);
    // It still stands once hydrated: every chunk it needs is precached.
    await expectHydratedOffline(page, "Vous êtes hors connexion");
    await page.goto("/ar/events");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("أنت غير متصل بالإنترنت");
    await expectHydratedOffline(page, "أنت غير متصل بالإنترنت");
    // Signed-in areas are network-only.
    await page.goto("/fr/profil");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Vous êtes hors connexion");

    // The API is never answered from a cache.
    const api = await page.evaluate(() =>
      fetch("/api/health").then(
        () => "served",
        () => "failed",
      ),
    );
    expect(api).toBe("failed");
    expect((await cachedUrls(page)).filter((path) => path.startsWith("/api"))).toEqual([]);

    await context.setOffline(false);
    await page.getByRole("link", { name: "Réessayer" }).click();
    await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(
      "Vous êtes hors connexion",
    );
  });

  test("an event opened from the calendar by a tap is readable offline too", async ({
    page,
    context,
  }) => {
    await page.goto("/fr/evenements");
    await waitForWorker(page);
    const card = page.locator('a[href^="/fr/evenements/fixture-calendrier"]').first();
    const path = await card.getAttribute("href");
    await card.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    const title = await page.getByRole("heading", { level: 1 }).textContent();
    // The page is saved in the background after the client-side navigation.
    await expect.poll(() => cachedUrls(page)).toContain(path);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title ?? "");
  });

  test("a new version waits, is offered, and applies only when the user refreshes", async ({
    page,
  }) => {
    test.skip(Boolean(process.env.BASE_URL), "Needs the local build's worker file");
    await page.goto("/fr");
    await waitForWorker(page);
    const firstWorker = await page.evaluate(
      () => navigator.serviceWorker.controller?.scriptURL ?? "",
    );
    expect(firstWorker).toMatch(/\/sw\.js$/);

    // A second deployment: the local server serves public/sw.js from disk.
    const original = await readFile(WORKER_FILE, "utf8");
    await writeFile(WORKER_FILE, `${original}\n// next deployment\n`);
    try {
      await page.evaluate(async () => {
        await (await navigator.serviceWorker.getRegistration())?.update();
      });
    } finally {
      await writeFile(WORKER_FILE, original);
    }
    const offer = page.getByText("Une nouvelle version est prête");
    await expect(offer).toBeVisible();
    // Nothing happens until the user chooses: the new worker waits.
    await page.evaluate(() => {
      (window as typeof window & { beforeRefresh?: boolean }).beforeRefresh = true;
    });
    expect(
      await page.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration())?.waiting),
      ),
    ).toBe(true);

    await Promise.all([
      page.waitForEvent("load"),
      page.getByRole("button", { name: "Actualiser" }).click(),
    ]);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as typeof window & { beforeRefresh?: boolean }).beforeRefresh ?? false,
      ),
    ).toBe(false);
    expect(
      await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return { waiting: Boolean(registration?.waiting), active: registration?.active?.state };
      }),
    ).toEqual({ waiting: false, active: "activated" });
  });

  test("repeat visits load build assets from the worker cache", async ({ page }) => {
    await page.goto("/fr");
    await waitForWorker(page);
    await page.goto(EVENT);
    const fromWorker: string[] = [];
    page.on("response", (response) => {
      if (response.url().includes("/_next/static/") && response.fromServiceWorker())
        fromWorker.push(response.url());
    });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(F.main.title);
    expect(fromWorker.some((url) => url.endsWith(".js"))).toBe(true);
    expect(fromWorker.some((url) => url.endsWith(".css"))).toBe(true);
  });

  test("a page answered for a session is never cached, and sign-out empties user caches", async ({
    page,
  }) => {
    await authenticate(page);
    await page.goto("/fr/bienvenue");
    await waitForWorker(page);
    await completeOnboarding(page);
    await expect(page).toHaveURL(/\/fr\/profil$/);
    await page.goto(EVENT);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(F.main.title);
    const pages = await cachedUrls(page);
    expect(pages).not.toContain(EVENT);
    expect(pages).not.toContain("/fr/profil");

    // What a signed-in feature saves explicitly (the offline card) and its local data.
    await page.goto("/fr/profil");
    const saved = await page.evaluate(
      () =>
        new Promise<unknown>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = (event) => resolve(event.data);
          navigator.serviceWorker.controller?.postMessage(
            { type: "CACHE_URLS", urls: ["/fr/profil"] },
            [channel.port2],
          );
        }),
    );
    expect(saved).toEqual({ type: "CACHE_URLS", cached: 1 });
    const writeOfflineStores = (write: boolean) =>
      page.evaluate(
        ({ name, write }) =>
          new Promise<number[]>((resolve, reject) => {
            const request = indexedDB.open(name);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction(
                ["cards", "manifest", "queue"],
                write ? "readwrite" : "readonly",
              );
              tx.onabort = () => reject(tx.error);
              if (write) {
                tx.objectStore("cards").put({ cardToken: "cached-card" });
                tx.objectStore("manifest").put({ key: "cached-manifest" });
                tx.objectStore("queue").put({ clientUuid: "unsynced-scan" });
              }
              const counts = ["cards", "manifest", "queue"].map((store) =>
                tx.objectStore(store).count(),
              );
              tx.oncomplete = () => resolve(counts.map((count) => count.result));
              db.close();
            };
          }),
        { name: OFFLINE_DB_NAME, write },
      );
    expect(await writeOfflineStores(true)).toEqual([1, 1, 1]);
    expect(await page.evaluate((name) => caches.has(name), USER_CACHE)).toBe(true);

    await page.getByRole("button", { name: "Se déconnecter", exact: true }).click();
    await expect(page).toHaveURL(/\/fr\/connexion$/);
    expect(await page.evaluate((name) => caches.has(name), USER_CACHE)).toBe(false);
    expect(await writeOfflineStores(false)).toEqual([0, 0, 1]);
  });
});
