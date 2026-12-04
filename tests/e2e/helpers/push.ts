import { and, desc, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { BrowserContext, Page } from "@playwright/test";

import { user } from "../../../src/db/schema/auth";
import { events } from "../../../src/db/schema/events";
import { notificationPreferences, pushSubscriptions } from "../../../src/db/schema/notifications";
import { organizers } from "../../../src/db/schema/organizers";
import { testMailbox } from "../../../src/db/test-support/test-mailbox";
import { getTestDatabaseUrl } from "../../helpers/db";

async function withDb<T>(run: (db: ReturnType<typeof drizzle>) => Promise<T>): Promise<T> {
  if (process.env.APP_ENV === "production") throw new Error("Push fixtures are test-only");
  const pool = new Pool({ connectionString: getTestDatabaseUrl(), max: 1 });
  try {
    return await run(drizzle(pool));
  } finally {
    await pool.end();
  }
}

/**
 * Safari on iPhone in a tab: `navigator.standalone` is false and there is no
 * `PushManager` (see detectPushSupport in src/lib/push/prompt.ts). Playwright's WebKit
 * matches that on macOS but not on Linux, so the iPhone journeys state it explicitly
 * and behave the same on every host. Applies to pages opened or navigated afterwards.
 */
export function emulateIphoneTab(target: Page | BrowserContext) {
  return target.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "standalone", {
      configurable: true,
      get: () => false,
    });
    Reflect.deleteProperty(window, "PushManager");
  });
}

/** The account's active push subscriptions, as saved by the page. */
export function readSubscriptions(email: string) {
  return withDb((db) =>
    db
      .select({ endpoint: pushSubscriptions.endpoint, label: pushSubscriptions.userAgentLabel })
      .from(pushSubscriptions)
      .innerJoin(user, eq(user.id, pushSubscriptions.userId))
      .where(and(eq(user.email, email), isNull(pushSubscriptions.revokedAt))),
  );
}

export function readPromptDismissals(email: string) {
  return withDb(async (db) => {
    const [row] = await db
      .select({ count: notificationPreferences.pushPromptDismissCount })
      .from(notificationPreferences)
      .innerJoin(user, eq(user.id, notificationPreferences.userId))
      .where(eq(user.email, email));
    return row?.count ?? 0;
  });
}

/** The account's saved "event day and day before" switch (null: defaults). */
export function readPreference(email: string) {
  return withDb(async (db) => {
    const [row] = await db
      .select({ eventDay: notificationPreferences.eventDay })
      .from(notificationPreferences)
      .innerJoin(user, eq(user.id, notificationPreferences.userId))
      .where(eq(user.email, email));
    return row ?? null;
  });
}

/**
 * No quiet hours for the account (start = end), so a journey that expects an immediate
 * push does not depend on the time of day it runs.
 */
export function disableQuietHours(email: string) {
  return withDb(async (db) => {
    const [account] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    if (!account) throw new Error("No account for the fixture email");
    await db
      .insert(notificationPreferences)
      .values({ userId: account.id, quietStart: "00:00", quietEnd: "00:00" })
      .onConflictDoUpdate({
        target: notificationPreferences.userId,
        set: { quietStart: "00:00", quietEnd: "00:00" },
      });
  });
}

/** The latest push captured for a device (E2E transport), or null. */
export function readCapturedPush(endpoint: string) {
  return withDb(async (db) => {
    const [row] = await db
      .select({ payload: testMailbox.payload })
      .from(testMailbox)
      .where(and(eq(testMailbox.toAddress, endpoint), eq(testMailbox.template, "push")))
      .orderBy(desc(testMailbox.createdAt))
      .limit(1);
    return (row?.payload as Record<string, unknown> | undefined) ?? null;
  });
}

/** Makes the signed-in fixture account the owner of the event's organizer. */
export function adoptEvent(email: string, eventId: string) {
  return withDb(async (db) => {
    const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    const [event] = await db
      .select({ organizerId: events.organizerId })
      .from(events)
      .where(eq(events.id, eventId));
    if (!owner || !event?.organizerId) throw new Error("Missing fixture account or event");
    await db
      .update(organizers)
      .set({ ownerUserId: owner.id })
      .where(eq(organizers.id, event.organizerId));
  });
}

/**
 * Delivers a push message to the page's service worker through Chromium's DevTools
 * protocol (what the push service would do), and returns what the worker shows.
 */
export async function deliverPush(context: BrowserContext, page: Page, data: string) {
  const session = await context.newCDPSession(page);
  const registration = new Promise<string>((resolve) => {
    session.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      const found = registrations.find((entry) => !entry.isDeleted);
      if (found) resolve(found.registrationId);
    });
  });
  await session.send("ServiceWorker.enable");
  await session.send("ServiceWorker.deliverPushMessage", {
    origin: new URL(page.url()).origin,
    registrationId: await registration,
    data,
  });
  await session.detach();
}

type Shown = { title: string; body: string; tag: string; url: string | null };

export async function shownNotifications(context: BrowserContext): Promise<Shown[]> {
  const [worker] = context.serviceWorkers();
  if (!worker) return [];
  return worker.evaluate(async () => {
    // The worker's global scope (no webworker types in the test project).
    const scope = self as unknown as {
      registration: {
        getNotifications: () => Promise<
          { title: string; body: string; tag: string; data: unknown }[]
        >;
      };
    };
    const shown = await scope.registration.getNotifications();
    return shown.map((entry) => ({
      title: entry.title,
      body: entry.body,
      tag: entry.tag,
      url: (entry.data as { url?: string } | null)?.url ?? null,
    }));
  });
}

/** Simulates the OS click in the real worker and navigates the test tab it would open. */
export async function clickShownNotification(context: BrowserContext, tag: string) {
  const [worker] = context.serviceWorkers();
  if (!worker) throw new Error("No active worker");
  await worker.evaluate(async (targetTag) => {
    type Tab = { navigate(url: string): Promise<Tab | null> };
    const scope = self as unknown as EventTarget & {
      registration: { getNotifications(): Promise<{ tag: string; close(): void }[]> };
      clients: {
        matchAll(options: { type: "window" }): Promise<Tab[]>;
        openWindow(url: string): Promise<Tab | null>;
      };
    };
    const notice = (await scope.registration.getNotifications()).find(
      (item) => item.tag === targetTag,
    );
    if (!notice) throw new Error("Notification was not displayed");
    const original = scope.clients.openWindow;
    scope.clients.openWindow = async (url) => {
      const [tab] = await scope.clients.matchAll({ type: "window" });
      if (!tab) throw new Error("No controlled tab");
      return tab.navigate(url);
    };
    try {
      const work: Promise<unknown>[] = [];
      scope.dispatchEvent(
        Object.assign(new Event("notificationclick"), {
          notification: notice,
          action: "",
          waitUntil: (promise: Promise<unknown>) => work.push(promise),
        }),
      );
      if (!work.length) throw new Error("The worker did not handle the notification click");
      await Promise.all(work);
    } finally {
      scope.clients.openWindow = original;
    }
  }, tag);
}

/**
 * Stands in for the browser's push service, which automated Chromium does not reach:
 * `subscribe` returns a subscription with a test endpoint (kept across pages of the
 * tab). Everything else is real: the permission, our sheet, the server and the worker.
 */
export async function fakePushService(context: BrowserContext) {
  await context.addInitScript(() => {
    const KEY = "e2e-push-endpoint";
    const make = (endpoint: string) => ({
      endpoint,
      expirationTime: null,
      options: { applicationServerKey: null, userVisibleOnly: true },
      getKey: () => null,
      toJSON: () => ({
        endpoint,
        expirationTime: null,
        keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) },
      }),
      unsubscribe: async () => {
        sessionStorage.removeItem(KEY);
        return true;
      },
    });
    PushManager.prototype.subscribe = async function subscribe() {
      const endpoint = `https://push.example.test/${crypto.randomUUID()}`;
      sessionStorage.setItem(KEY, endpoint);
      return make(endpoint) as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async function getSubscription() {
      const endpoint = sessionStorage.getItem(KEY);
      return (endpoint ? make(endpoint) : null) as unknown as PushSubscription | null;
    };
  });
}

/** Complete either optional sheet before continuing an unrelated registration journey. */
export async function closeRegistrationOffers(page: Page) {
  const install = page.getByRole("dialog", {
    name: /^(Installer l’application|تثبيت التطبيق|Install the app)$/,
  });
  const close = install.getByRole("button", {
    name: /^(Compris|فهمت|Got it|Plus tard|لاحقًا|Maybe later)$/,
  });
  const push = page
    .getByTestId("push-offer")
    .getByRole("button", { name: /^(Pas maintenant|ليس الآن|Not now)$/ });
  const offer = close.or(push).first();
  if (
    await offer.waitFor({ state: "visible", timeout: 3000 }).then(
      () => true,
      () => false,
    )
  ) {
    await offer.click();
    await offer.waitFor({ state: "hidden" });
  }
}

/**
 * After a registration the notification sheet may open (the iPhone steps in WebKit's
 * iPhone emulation): journeys about something else close it with "Not now".
 */
export async function closePushOffer(page: Page) {
  const notNow = page
    .getByTestId("push-offer")
    .getByRole("button", { name: /^(Pas maintenant|ليس الآن|Not now)$/ });
  await notNow
    .waitFor({ state: "visible", timeout: 3_000 })
    .then(async () => {
      await notNow.click();
      await notNow.waitFor({ state: "hidden" });
    })
    .catch(() => undefined);
}
