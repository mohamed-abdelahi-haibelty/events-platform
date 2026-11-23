import { protectedPath } from "@/lib/auth/protected-path";
import { LOCALES } from "@/lib/config";
import { routing } from "@/lib/i18n/routing";
import { SESSION_HEADER } from "@/lib/pwa/protocol";

/** The parts of a request the worker decides on (a `Request` satisfies it). */
export type RequestFacts = { url: URL; method: string; mode: RequestMode; headers: Headers };

/** Which caching strategy applies; see the caching table in `docs/pwa.md`. */
export type RequestKind =
  "static" | "icon" | "image" | "public-page" | "private-page" | "network-only";

const CLOUDINARY_HOST = "res.cloudinary.com";
const ICON_PATH =
  /^\/(?:icons\/|brand\/|screenshots\/|apple-icon[^/]*\.png$|icon[^/]*\.(?:svg|png)$|favicon\.ico$)/;
const SIGN_IN_PATHS = new Set<string>(Object.values(routing.pathnames["/sign-in"]));
/** Pages outside the signed-in areas that still must never be cached. */
const PRIVATE_SECTIONS = ["dev", "cards", "carte", "launch"];

/**
 * Signed-in areas, authentication pages, the development harnesses and card pages:
 * network-only. `protectedPath` is the same section list the proxy guards.
 */
function isPrivatePage(pathname: string): boolean {
  if (pathname === "/launch" || protectedPath(pathname)) return true;
  const [locale, section, ...rest] = pathname.split("/").filter(Boolean);
  if (!LOCALES.some((value) => value === locale) || section === undefined) return false;
  return (
    SIGN_IN_PATHS.has(`/${[section, ...rest].join("/")}`) || PRIVATE_SECTIONS.includes(section)
  );
}

export function classifyRequest(facts: RequestFacts, origin: string): RequestKind {
  const { url, method, mode, headers } = facts;
  // Server Actions are POST requests with a `Next-Action` header; nothing but GET is cached.
  if (method !== "GET" || headers.has("next-action")) return "network-only";
  if (url.origin !== origin) {
    return url.hostname === CLOUDINARY_HOST && /^\/[^/]+\/image\//.test(url.pathname)
      ? "image"
      : "network-only";
  }
  const { pathname } = url;
  if (pathname === "/api" || pathname.startsWith("/api/")) return "network-only";
  if (pathname.startsWith("/_next/static/")) return "static";
  if (ICON_PATH.test(pathname)) return "icon";
  if (mode === "navigate") return isPrivatePage(pathname) ? "private-page" : "public-page";
  return "network-only";
}

/**
 * A client-side navigation fetches only router data (`RSC: 1`), never the page, so the
 * page would be missing offline. For a real navigation (not a prefetch) to a public
 * page, this is the page address the worker saves in the background.
 */
export function routerNavigationPage(facts: RequestFacts, origin: string): string | null {
  const { url, method, headers } = facts;
  if (
    method !== "GET" ||
    url.origin !== origin ||
    headers.get("rsc") !== "1" ||
    headers.has("next-router-prefetch")
  )
    return null;
  const page = new URL(url);
  page.searchParams.delete("_rsc");
  return classifyRequest({ ...facts, url: page, mode: "navigate" }, origin) === "public-page"
    ? page.href
    : null;
}

type ResponseFacts = Pick<Response, "status" | "type" | "redirected" | "headers">;

/**
 * Whether a public page response may enter the shared pages cache. Next.js marks
 * per-request pages `private, no-store` for every visitor, so the browser cache
 * headers cannot tell anonymous pages apart; the proxy's session marker does.
 */
export function isCacheablePageResponse(response: ResponseFacts): boolean {
  return (
    response.status === 200 &&
    response.type === "basic" &&
    !response.redirected &&
    !response.headers.has(SESSION_HEADER)
  );
}

/** Scanner documents and API results stay out of every Cache Storage cache. */
export function canExplicitlyCache(pathname: string) {
  const [, first = "", area] = pathname.split("/");
  return first !== "api" && !(LOCALES.some((locale) => locale === first) && area === "scan");
}

/** Only fixed public card variants can be prefetched from a saved card document. */
const CARD_IMAGE =
  /https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/t_(?:(?:cover_card|cover_page|cover_wide|card_art_screen)\/f_auto\/(?:prod|preview|dev)\/card_artwork|(?:logo_small|logo_card)\/f_auto\/(?:prod|preview|dev)\/organizer_logo)\/[A-Za-z0-9_-]{1,100}(?=[" ,])/g;

export function cardImageUrls(html: string) {
  return [...new Set(html.match(CARD_IMAGE) ?? [])].slice(0, 5);
}
