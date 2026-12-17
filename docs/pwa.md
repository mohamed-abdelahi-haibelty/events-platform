# Installable app and offline behaviour

The site is a Progressive Web App: it can be added to the home screen, repeat visits
load from a service worker cache, visited public pages stay readable offline, and a new
deployment is offered to the user instead of being forced on them.

**Built:** manifest, icons, iOS tags, the service worker and its caching rules, the
offline page, the update flow, platform helpers, install-prompt capture, the explicit
offline cache API, the device database wrapper, registration cards, sign-out cleanup
and a data-free shell for [offline scanning](scanning.md).
**Built:** contextual install offers and the localized `/install` guide.

## Manifest and icons

- `src/app/manifest.ts` builds `/manifest.webmanifest` with `buildManifest`
  (`src/lib/pwa/manifest.ts`): name, short name, description, `id`, a start URL with
  `?source=pwa`, root scope, standalone display, theme and background colour, `lang`/`dir`,
  icons, screenshots and the "My registrations" and "Scanner" shortcuts. Browsers read
  one manifest per site, so its text is French (the default locale); the start URL is
  `/launch?source=pwa`. Locale negotiation comes first. The launch route verifies the
  existing session and redirects to My events or the public calendar. Its response is
  private and excluded from service worker caches.
- Colours come from `PWA` in `src/lib/config.ts` and must equal the design system's
  canvas `--background` (a unit test checks).
- Icons in `public/icons/` (rounded 192/512, maskable 192/512, monochrome E) are rendered
  from the SVGs in `public/brand/` by `pnpm exec tsx scripts/generate-brand-assets.ts`. Screenshots in
  `public/screenshots/` are real captures taken by `scripts/capture-pwa-screenshots.ts`
  against a local server (`BASE_URL` defaults to `http://localhost:3000`).
- iOS reads the home-screen title and status bar from `appleWebApp` metadata in the
  root layout and the touch icon from `src/app/apple-icon.png`; `theme-color` comes from
  the layout's `viewport` export.
- Installability is checked with Chrome's own verdict (`Page.getInstallabilityErrors`) in
  the browser tests and in the preview/production smoke (`tests/deployment/pwa.spec.ts`).
  Lighthouse 13 no longer has an installability audit.

## Install experience

Every install button (header menu, home tile, calendar and scanner banners, the
registration offer) goes through `InstallLink` or `openInstallGuide`:

- Chromium with a captured prompt: the browser's own one-tap install.
- A phone or tablet without one: the **animated guide** opens in a bottom sheet on the
  current page. A drawn phone screen shows each step (Safari's Share button, the Add to
  Home Screen row, the Add button; or Chrome's ⋮ menu, Install app, Install) with a
  finger tapping the control, then the app icon landing on a home screen. Steps play by
  themselves every 3.4 s, can be paused or stepped through, and stay on a still frame
  under reduced motion.
- An in-app browser (WhatsApp, Facebook, Instagram, TikTok…): an **Open in Safari** /
  **Open in Chrome** button leaves for the real browser on `/install` (iOS 17+
  `x-safari-https://`, Android Chrome `intent://` with the page as fallback), and the
  demo shows the app's ⋯ menu → Open in browser for apps that block the switch. No link
  to copy.
- A computer, or the installed app: the `/install` page.

The dialog is hosted once by `InstallRuntime` in the root layout
(`install-guide-host.tsx`), so its labels come with every page (about 2 KB of text) and
its code loads only when it opens. The step model is `lib/guide-steps.ts`; the drawn
screens and controls are `components/install-demo.tsx`.

On a phone, `/install` shows the same demo inline, one tab per kind of device, opened
on the visitor's own.

On a computer, `/install` shows a dark header with a QR code to the same guide (drawn on
the server with `qrPath`, no client code), the iPhone and Android steps side by side, three
short feature tiles and a one-line instruction for the computer. The device tabs are
phone and tablet only there; the questions are shared.

Automatic offers are quiet in standalone mode, after installation, for 30 days
after a dismissal, and after an offer in the same browser session. Registration
earns a sheet only after the account's first successful submission. The calendar
shows an inline banner from the second browser session. The scanner shows the
banner before the camera or manual entry starts. The permanent guide stays
available throughout the quiet period.

Chromium's captured event is consumed from the user's click. iPhone shows Safari's
toolbar at the bottom; iPad and other iOS browsers at the top. The drawn screens mirror
in Arabic.
An installed window records a standalone launch and offers a one-time tip about
opening a card while online. PostHog records offer shown, accepted, dismissed,
installation, and standalone launch. The automatic offer records only the variant
and trigger, and early funnel events wait in memory for the consent-aware transport.

## Service worker

Source in `src/sw/`, built to `public/sw.js` (ignored by git) by
`scripts/build-service-worker.ts`, which `pnpm build` runs after `next build`. It uses
Serwist's runtime (`serwist`) bundled with esbuild: Serwist's Turbopack integration
serves the worker from a `force-static` route handler, which Cache Components forbids.

| Request                                      | Strategy                                                  | Cache           |
| -------------------------------------------- | --------------------------------------------------------- | --------------- |
| Offline page and scanner shell (each locale) | Precached at install, versioned by build                  | `hec-precache`  |
| Build assets (`/_next/static`)               | Cache-first, 300 entries, 1 year                          | `hec-static-v1` |
| Icons, brand images, screenshots             | Cache-first, 40 entries, 30 days                          | `hec-icons-v2`  |
| Cloudinary images                            | Stale-while-revalidate (CORS fetch), 120 entries, 30 days | `hec-images-v1` |
| Public page navigations                      | Network-first, 3 s timeout → cached page → offline page   | `hec-pages-v1`  |
| Scanner event and home pages                 | Network-only, then the data-free scanner shell            | —               |
| Signed-in, sign-in, `/dev`, `/cards` pages   | Network-only → saved user page → offline page             | (`hec-user-v1`) |
| `/api/*`, Server Actions, any non-GET        | Network only, never cached                                | —               |

- Which rule applies is decided by `classifyRequest` in `src/sw/routes.ts` (unit tested);
  signed-in sections reuse the proxy's `protectedPath` list.
- **No per-user page enters the shared pages cache.** Next.js marks every per-request
  page `private, no-store` for every visitor, so cache headers cannot tell anonymous
  pages apart. Instead `src/proxy.ts` sets `x-hec-session: 1` on every page response to a
  request carrying a session cookie (presence only, no database), and
  `isCacheablePageResponse` refuses those, along with errors and redirects.
- A client-side navigation fetches only router data, so for a real navigation (not a
  prefetch) to a public page the worker also fetches that page in the background through
  the same network-first strategy (`routerNavigationPage`). This costs one extra page
  download per tap and makes tapped events readable offline too.
- Precache holds the offline page of each locale and the stylesheets. When the worker
  activates, it reads those precached pages and caches every build asset they name
  (scripts, client-component chunks in their router data, fonts) through the static
  strategy; without them the offline page would fail on its first missing chunk while
  hydrating. Assets the visitor already loaded come from the browser cache. Other scripts
  are cached on first use; precaching every chunk would download about 1 MB on a first
  visit over mobile data. (Reading the prerendered HTML at build time does not work on
  Vercel, whose build output does not keep it at the local path.)
- Navigation preload is on; `clientsClaim` lets the first visit's worker control the page.
- Caches are versioned by `CACHE_VERSION` in `src/lib/pwa/protocol.ts`. On activate, the
  worker deletes every `hec-` runtime cache the current version does not list. Bump the
  version whenever a cache's contents or format change.
- Unexpected worker errors go to Sentry through `src/sw/report.ts`: the browser SDK does
  not support service workers, so the worker posts one envelope per error (at most five
  per worker lifetime) through the pages' privacy filter (`beforeSend`, message redacted).
- `/sw.js` is served with `Cache-Control: no-cache` and its own Content-Security-Policy
  (`default-src 'none'`; connections only to the site, Cloudinary and Sentry), set in
  `next.config.ts`. The site has no page-level CSP yet; it is planned with the security
  hardening work.

Web push: the worker also handles `push`, `notificationclick` and
`pushsubscriptionchange`; see [notifications](notifications.md#service-worker).

## Registration and updates

- `PwaRuntime` (`src/components/pwa/`) in the root layout registers the worker after the
  page is interactive, only when `isServiceWorkerEnabled(NEXT_PUBLIC_APP_ENV)`:
  production, preview and the `test` production build used by browser tests; never in
  development. A refused registration (private modes, policies, offline) only logs a
  console warning: the site works without a worker, and the deployment smoke test
  fails if a deployment's worker cannot register.
- Update flow: a new worker installs and waits. The page shows "A new version is ready —
  Refresh". Only that tap sends `SKIP_WAITING`; when the new worker takes control, that
  tab reloads (other tabs keep their state). The page also checks for an update when it
  becomes visible again after 30 minutes, because an installed app rarely makes the full
  navigations on which browsers check.
- **Reload guard** (`src/lib/pwa/reload-guard.ts`): `holdReload()` returns a release
  function; while any hold exists `canReloadNow()` is false and a chosen refresh waits
  ("The update will apply as soon as the current action is finished"). `useActionForm`
  holds during every submission, and the scanner holds while the camera is active.
- When a document was answered from the pages cache, the page shows "Saved copy: this
  content may be out of date" (the worker answers a `DOCUMENT_SOURCE` message). The
  offline banner also shows while the device is offline.

## Hooks for offline features

| API                                                            | Use                                                                                                             |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `cacheForOffline(urls)` / `removeFromOffline(urls)`            | Save or drop same-origin pages (≤ 20 per call) in the user cache; a signed-in page saved this way opens offline |
| `openOfflineDb()` / `OFFLINE_STORES` (`src/lib/pwa/idb.ts`)    | The device database (`idb`); declare stores and bump `OFFLINE_DB_VERSION`                                       |
| `clearUserOfflineData()`                                       | Sign-out hook: clears private cached content, with a 3 s wait limit and the scanner queue preserved             |
| `postToWorker(message)`                                        | Typed message channel to the active worker (`WorkerRequest` in `protocol.ts`)                                   |
| `getPlatform()` / `isStandalone()` (`src/lib/pwa/platform.ts`) | `android-chromium`, `android-other`, `ios-safari`, `ios-other`, `in-app`, `desktop`                             |
| `onInstallPromptAvailable(callback)`                           | The captured `beforeinstallprompt` event for the install sheet                                                  |

Both sign-out buttons call `clearUserOfflineData()` after a successful sign-out, before
leaving the page. A new sign-in clears the previous scanner’s private display data. Scanner APIs and event documents are ineligible for explicit caching.

## Testing

- Install (`tests/e2e/install.spec.ts`): the animated guide from the menu and the page
  in French and Arabic at 360 px, the desktop layout with its QR code, platform guides,
  the WhatsApp way out, second-session timing, registration, dismissal, launch and the
  offline tip. The monitoring suite exercises the PostHog funnel.
- Unit: route matcher, cacheable responses, router navigations, worker messages, reporter,
  reload guard, platform detection, install prompt, explicit cache and sign-out cleanup.
- Browser (`tests/e2e/pwa.spec.ts`, Chromium for worker journeys): installability, iOS
  tags, offline reading of a visited event (directly and by a tap), the offline page in
  French and Arabic for unvisited and signed-in pages, the API never served from cache,
  build assets served by the worker, the update flow, and sign-out emptying user caches.
  Every other journey runs with `serviceWorkers: "block"` (Playwright config) so no test
  is answered from a worker cache by accident.
- To try the worker locally, build like `pnpm verify`: `APP_ENV=test pnpm build && pnpm start`
  (a build with `APP_ENV=development` from `.env.local` does not register it).

## Registration cards (Built)

Viewed cards are explicitly saved with `cacheForOffline`; the account’s My cards list
is kept in IndexedDB and its page saved in the user cache. Card links use full page
navigation so the worker can answer offline. The QR is inline SVG in the saved HTML.
Online account sync updates the current-day check-in timestamp in IndexedDB and
refreshes saved card HTML when that timestamp changes. A failed refresh leaves the
page available and is retried on the next account sync. Online sync removes cancelled
and vanished entries. Opening a cancelled card also removes its saved page. Sign-out
clears the user cache, offline cards and animation markers. Shared public page caches
never store card HTML. `cards.spec.ts`, `scanner.spec.ts` and `pwa.spec.ts` cover
offline card access, stamp refresh and sign-out clearing.
