/**
 * The contract between the pages and the service worker (`src/sw/`): cache names,
 * the session marker and the messages the worker accepts. Pure constants and types,
 * so both bundles can import it.
 */

/** Bump to discard every runtime cache on the next activation (cleanup on activate). */
export const CACHE_VERSION = "v1";

const CACHE_PREFIX = "hec-";

/**
 * Icons and brand images are cache-first, so a brand change bumps this version alone:
 * the old icons go, while saved registration cards and pages stay.
 */
const ICONS_CACHE_VERSION = "v2";

/** Every cache this app owns starts with the prefix and ends with the version. */
export const CACHE_NAMES = {
  /** Serwist's precache (offline page, stylesheets); Serwist versions entries itself. */
  precacheId: "hec",
  /** Hashed build assets (`/_next/static`), cache-first. */
  static: `${CACHE_PREFIX}static-${CACHE_VERSION}`,
  /** Icons, brand images and screenshots from `public/`, cache-first. */
  icons: `${CACHE_PREFIX}icons-${ICONS_CACHE_VERSION}`,
  /** Cloudinary images, stale-while-revalidate. */
  images: `${CACHE_PREFIX}images-${CACHE_VERSION}`,
  /** Anonymous public pages, network-first. Never holds a response for a session. */
  pages: `${CACHE_PREFIX}pages-${CACHE_VERSION}`,
  /** Pages a signed-in feature saved explicitly (registration cards). Cleared on sign-out. */
  user: `${CACHE_PREFIX}user-${CACHE_VERSION}`,
} as const;

export function isOwnCache(name: string): boolean {
  return name.startsWith(CACHE_PREFIX);
}

/** Runtime caches of the current version; any other `hec-` runtime cache is stale. */
export const CURRENT_RUNTIME_CACHES: readonly string[] = [
  CACHE_NAMES.static,
  CACHE_NAMES.icons,
  CACHE_NAMES.images,
  CACHE_NAMES.pages,
  CACHE_NAMES.user,
];

/**
 * Set by `src/proxy.ts` on every page response to a request that carries a session
 * cookie. The worker never stores such a response in the shared pages cache.
 */
export const SESSION_HEADER = "x-hec-session";

/** Network-first navigations fall back to the cached page after this long. */
export const NAVIGATION_TIMEOUT_SECONDS = 3;

/** Upper bound of one explicit-cache request (a few card pages and their images). */
export const MAX_OFFLINE_URLS = 20;

export type WorkerRequest =
  | { type: "SKIP_WAITING" }
  | { type: "CACHE_URLS"; urls: string[] }
  | { type: "REMOVE_URLS"; urls: string[] }
  | { type: "CLEAR_USER_DATA" }
  | { type: "DOCUMENT_SOURCE" };

export type WorkerReply =
  | { type: "CACHE_URLS"; cached: number }
  | { type: "REMOVE_URLS"; removed: number }
  | { type: "CLEAR_USER_DATA"; cleared: true }
  | { type: "DOCUMENT_SOURCE"; fromCache: boolean };

/** Validates a message from a page before the worker acts on it. */
export function parseWorkerRequest(data: unknown): WorkerRequest | null {
  if (typeof data !== "object" || data === null || !("type" in data)) return null;
  const { type } = data;
  switch (type) {
    case "SKIP_WAITING":
    case "CLEAR_USER_DATA":
    case "DOCUMENT_SOURCE":
      return { type };
    case "CACHE_URLS":
    case "REMOVE_URLS": {
      const urls = "urls" in data ? data.urls : undefined;
      if (
        !Array.isArray(urls) ||
        urls.length === 0 ||
        urls.length > MAX_OFFLINE_URLS ||
        !urls.every((url): url is string => typeof url === "string" && url.length <= 2048)
      )
        return null;
      return { type, urls };
    }
    default:
      return null;
  }
}
