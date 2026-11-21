/// <reference lib="webworker" />
/**
 * The service worker, served from `/sw.js` at the root scope. Bundled after
 * `next build` by `scripts/build-service-worker.ts`, which injects the precache list
 * (the offline page per locale and the stylesheets) as `self.__SW_MANIFEST`.
 * Strategies follow the caching table in `docs/pwa.md`.
 */
import {
  CacheFirst,
  ExpirationPlugin,
  NetworkFirst,
  NetworkOnly,
  type PrecacheEntry,
  type RouteMatchCallback,
  Serwist,
  type SerwistPlugin,
  StaleWhileRevalidate,
} from "serwist";

import { scannerSyncEventId, syncDevice } from "@/features/scan/device-network";
import {
  expireScannerManifests,
  openScannerScope,
  ScannerAccessChanged,
} from "@/features/scan/device-store";
import { DEFAULT_LOCALE, LOCALES } from "@/lib/config";
import { SCAN_EVENT_PATH, SCANNER_PERMISSIONS_POLICY } from "@/lib/pwa/scanner-route";
import {
  CACHE_NAMES,
  CURRENT_RUNTIME_CACHES,
  isOwnCache,
  NAVIGATION_TIMEOUT_SECONDS,
  parseWorkerRequest,
  type WorkerReply,
  type WorkerRequest,
} from "@/lib/pwa/protocol";
import { createWorkerReporter } from "./report";
import { clickTarget, ownPageUrl, parsePushPayload } from "./push";
import {
  canExplicitlyCache,
  cardImageUrls,
  classifyRequest,
  isCacheablePageResponse,
  type RequestKind,
  routerNavigationPage,
} from "./routes";

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  /** Offline page address per locale, injected at build time. */
  __SW_OFFLINE_PAGES: Record<string, string>;
  __SW_SCAN_SHELLS: Record<string, string>;
};

const ORIGIN = self.location.origin;
const OFFLINE_ASSET = /\/_next\/static\/[\w./-]+/g;
const DAY = 24 * 60 * 60;

const report = createWorkerReporter({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN ?? "",
  release: process.env.APP_COMMIT_SHA ?? "",
  environment: process.env.NEXT_PUBLIC_APP_ENV ?? "",
});
self.addEventListener("error", (event) => void report(event.error));
self.addEventListener("unhandledrejection", (event) => void report(event.reason));

const kind =
  (expected: RequestKind): RouteMatchCallback =>
  ({ url, request }) =>
    classifyRequest(
      { url, method: request.method, mode: request.mode, headers: request.headers },
      ORIGIN,
    ) === expected;

/**
 * Documents answered from the pages cache, by the client they created. A page asks
 * once after loading (`DOCUMENT_SOURCE`) so it can say the copy may be outdated.
 */
const servedFromCache = new Set<string>();
const rememberCachedDocument: SerwistPlugin = {
  cachedResponseWillBeUsed: async ({ cachedResponse, event }) => {
    const clientId = event instanceof FetchEvent ? event.resultingClientId : "";
    if (cachedResponse && clientId) {
      servedFromCache.add(clientId);
      if (servedFromCache.size > 20)
        servedFromCache.delete(servedFromCache.values().next().value ?? "");
    }
    return cachedResponse;
  },
};

/** The offline page in the language of the address asked for (default locale otherwise). */
function offlinePageFor(requestUrl: string): string {
  const prefix = new URL(requestUrl).pathname.split("/")[1];
  const locale = LOCALES.find((value) => value === prefix) ?? DEFAULT_LOCALE;
  return self.__SW_OFFLINE_PAGES[locale] ?? "";
}

/**
 * A signed-in page the user saved explicitly (a registration card) opens offline;
 * any other one shows the offline page. Serwist adds its own fallback only to
 * strategies without a `handlerDidError` plugin, so this one falls back itself.
 */
const savedUserPage: SerwistPlugin = {
  handlerDidError: async ({ request }) => {
    const [, locale = "", area] = new URL(request.url).pathname.split("/");
    if (area === "scan") {
      const shell = self.__SW_SCAN_SHELLS[locale];
      if (shell) {
        const response = await serwist.matchPrecache(shell);
        if (response) {
          // Preserve the requested event URL so retrying requests the authorized page.
          const headers = new Headers(response.headers);
          headers.delete("content-encoding");
          headers.delete("content-length");
          if (SCAN_EVENT_PATH.test(new URL(request.url).pathname))
            headers.set("permissions-policy", SCANNER_PERMISSIONS_POLICY);
          return new Response(response.body, { headers });
        }
      }
    }
    if (area === "scan") return serwist.matchPrecache(offlinePageFor(request.url));
    return (
      (await caches.open(CACHE_NAMES.user).then((cache) => cache.match(request))) ??
      (await serwist.matchPrecache(offlinePageFor(request.url)))
    );
  },
};

const staticAssets = new CacheFirst({
  cacheName: CACHE_NAMES.static,
  plugins: [
    new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 365 * DAY, purgeOnQuotaError: true }),
  ],
});

const cloudImages = new StaleWhileRevalidate({
  cacheName: CACHE_NAMES.images,
  plugins: [
    // Images are requested without CORS; Cloudinary allows CORS, and a CORS
    // response is stored at its real size (an opaque one counts as megabytes).
    {
      requestWillFetch: async ({ request }) =>
        new Request(request.url, { mode: "cors", credentials: "omit" }),
    },
    { cacheWillUpdate: async ({ response }) => (response.status === 200 ? response : null) },
    new ExpirationPlugin({
      maxEntries: 120,
      maxAgeSeconds: 30 * DAY,
      purgeOnQuotaError: true,
    }),
  ],
});

const pages = new NetworkFirst({
  cacheName: CACHE_NAMES.pages,
  networkTimeoutSeconds: NAVIGATION_TIMEOUT_SECONDS,
  plugins: [
    {
      cacheWillUpdate: async ({ response }) =>
        isCacheablePageResponse(response) ? response : null,
    },
    rememberCachedDocument,
    new ExpirationPlugin({
      maxEntries: 50,
      maxAgeSeconds: 30 * DAY,
      purgeOnQuotaError: true,
    }),
  ],
});

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST ?? [],
  precacheOptions: { cleanupOutdatedCaches: true },
  cacheId: CACHE_NAMES.precacheId,
  // A new version waits until the user chooses "Refresh" (SKIP_WAITING below).
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  disableDevLogs: true,
  runtimeCaching: [
    {
      matcher: kind("static"),
      handler: staticAssets,
    },
    {
      matcher: kind("icon"),
      handler: new CacheFirst({
        cacheName: CACHE_NAMES.icons,
        plugins: [
          new ExpirationPlugin({
            maxEntries: 40,
            maxAgeSeconds: 30 * DAY,
            purgeOnQuotaError: true,
          }),
        ],
      }),
    },
    {
      matcher: kind("image"),
      handler: cloudImages,
    },
    { matcher: kind("public-page"), handler: pages },
    {
      matcher: kind("private-page"),
      handler: new NetworkOnly({ plugins: [savedUserPage] }),
    },
  ],
  fallbacks: {
    // Any page that cannot be served shows the offline page in the visitor's language.
    entries: LOCALES.map((locale) => ({
      url: self.__SW_OFFLINE_PAGES[locale] ?? "",
      matcher: ({ request }) =>
        request.destination === "document" &&
        offlinePageFor(request.url) === self.__SW_OFFLINE_PAGES[locale],
    })),
  },
});

/**
 * The offline page hydrates when it is shown, so every script and font it names must
 * be cached too, or the first missing chunk replaces it with the error view. Read from
 * the precached copies once they are complete, cached through the static strategy
 * (expiry included); assets the visitor already loaded come from the browser cache.
 */
async function cacheOfflinePageAssets(event: ExtendableEvent) {
  const urls = new Set<string>();
  for (const page of [
    ...Object.values(self.__SW_OFFLINE_PAGES),
    ...Object.values(self.__SW_SCAN_SHELLS),
  ]) {
    const html = await (await serwist.matchPrecache(page))?.text();
    for (const match of (html ?? "").replaceAll("\\/", "/").matchAll(OFFLINE_ASSET))
      urls.add(match[0]);
  }
  await Promise.allSettled(
    [...urls].map((url) => staticAssets.handle({ event, request: new Request(url) })),
  );
}

/** Versioned caches: anything this app owns that the current version does not use goes. */
self.addEventListener("activate", (event) => {
  event.waitUntil(expireScannerManifests().catch(() => undefined));
  event.waitUntil(cacheOfflinePageAssets(event).catch((error: unknown) => report(error)));
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter(
              (name) =>
                isOwnCache(name) &&
                !name.includes("precache") &&
                !CURRENT_RUNTIME_CACHES.includes(name),
            )
            .map((name) => caches.delete(name)),
        ),
      ),
  );
});

const ownPage = (value: string) => ownPageUrl(value, ORIGIN);

async function handle(
  message: WorkerRequest,
  source: Client | null,
  event: ExtendableMessageEvent,
): Promise<WorkerReply | null> {
  switch (message.type) {
    case "SKIP_WAITING":
      await self.skipWaiting();
      return null;
    case "CACHE_URLS": {
      const cache = await caches.open(CACHE_NAMES.user);
      let cached = 0;
      for (const url of message.urls.map(ownPage)) {
        if (!url || !canExplicitlyCache(new URL(url).pathname)) continue;
        const response = await fetch(url, { credentials: "same-origin" }).catch(() => null);
        if (response?.status === 200 && !response.redirected) {
          const images = /\/(?:cards|carte)\/[^/]+$/.test(new URL(url).pathname)
            ? cardImageUrls(await response.clone().text())
            : [];
          await cache.put(url, response);
          cached += 1;
          if (images.length) {
            const imageCache = await caches.open(CACHE_NAMES.images);
            await Promise.allSettled(
              images.map(async (image) => {
                if (!(await imageCache.match(image))) {
                  await cloudImages.handle({
                    event,
                    request: new Request(image, { mode: "cors" }),
                  });
                }
              }),
            );
          }
        }
      }
      return { type: "CACHE_URLS", cached };
    }
    case "REMOVE_URLS": {
      const cache = await caches.open(CACHE_NAMES.user);
      let removed = 0;
      for (const url of message.urls.map(ownPage))
        if (url && (await cache.delete(url))) removed += 1;
      return { type: "REMOVE_URLS", removed };
    }
    case "CLEAR_USER_DATA":
      await caches.delete(CACHE_NAMES.user);
      return { type: "CLEAR_USER_DATA", cleared: true };
    case "DOCUMENT_SOURCE":
      return {
        type: "DOCUMENT_SOURCE",
        fromCache: source ? servedFromCache.has(source.id) : false,
      };
    default: {
      const unhandled: never = message;
      return unhandled;
    }
  }
}

self.addEventListener("message", (event) => {
  const message = parseWorkerRequest(event.data);
  if (!message) return;
  const source = event.source instanceof Client ? event.source : null;
  event.waitUntil(
    handle(message, source, event).then(
      (reply) => {
        if (reply) event.ports[0]?.postMessage(reply);
      },
      (error: unknown) => {
        event.ports[0]?.postMessage(null);
        return report(error);
      },
    ),
  );
});

/**
 * A client-side navigation to a public page also saves that page, through the same
 * strategy (session rule and expiry included), so it stays readable offline. The
 * router request itself is left untouched; this runs after it, in the background.
 */
let nextManifestCleanup = 0;
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode === "navigate" && nextManifestCleanup <= Date.now()) {
    nextManifestCleanup = Date.now() + 60 * 60 * 1_000;
    event.waitUntil(expireScannerManifests().catch(() => undefined));
  }
  const page = routerNavigationPage(
    {
      url: new URL(request.url),
      method: request.method,
      mode: request.mode,
      headers: request.headers,
    },
    ORIGIN,
  );
  if (!page) return;
  event.waitUntil(
    pages
      .handle({
        event,
        request: new Request(page, {
          credentials: "same-origin",
          headers: { accept: "text/html" },
        }),
      })
      .catch(() => undefined),
  );
});

/** Notification buttons: not in TypeScript's `NotificationOptions` any more. */
type PushNotificationOptions = NotificationOptions & {
  actions?: { action: string; title: string }[];
};

/** A push from the server: shown with its tag, so a newer one replaces the older. */
self.addEventListener("push", (event) => {
  let data: unknown = null;
  try {
    data = event.data?.json();
  } catch {
    return;
  }
  const push = parsePushPayload(data, ORIGIN);
  if (!push) return;
  const options: PushNotificationOptions = {
    body: push.body,
    icon: push.icon,
    badge: push.badge,
    tag: push.tag,
    dir: "auto",
    data: push,
    actions: push.actions.map(({ action, title }) => ({ action, title })),
  };
  event.waitUntil(self.registration.showNotification(push.title, options));
});

/**
 * A click focuses a tab already on that page, or opens it (same origin only), and
 * tells the server the notification was read.
 */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const push = parsePushPayload(event.notification.data, ORIGIN);
  if (!push) return;
  const target = clickTarget(push, event.action);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => client.url === target);
      if (open) await open.focus();
      else await self.clients.openWindow(target);
      await fetch("/api/notifications/opened", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: push.id }),
      }).catch(() => undefined);
    })(),
  );
});

/** The browser renewed or dropped the subscription: subscribe again and tell the server. */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const key = event.oldSubscription?.options.applicationServerKey;
      const renewed =
        event.newSubscription ??
        (key
          ? await self.registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: key,
            })
          : null);
      if (!renewed) return;
      await fetch("/api/push/subscription", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          oldEndpoint: event.oldSubscription?.endpoint ?? null,
          subscription: renewed.toJSON(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
    })().catch((error: unknown) => report(error)),
  );
});

// Background Sync is an extra trigger. The open page drives sync in every browser.
self.addEventListener("sync", (event) => {
  if (!("tag" in event) || typeof event.tag !== "string" || !("waitUntil" in event)) return;
  const eventId = scannerSyncEventId(event.tag);
  if (!eventId) return;
  (event as ExtendableEvent).waitUntil(
    (async () => {
      const scope = await openScannerScope(eventId);
      if (!scope) return;
      try {
        const result = await syncDevice(scope, eventId, false);
        if (result.more || result.results.some((item) => item.outcome === "retry"))
          throw new Error("Scanner batch needs another sync");
      } catch (error) {
        if (!(error instanceof ScannerAccessChanged)) throw error;
      }
    })(),
  );
});

serwist.addEventListeners();
