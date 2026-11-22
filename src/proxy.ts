import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { protectedPath } from "@/lib/auth/protected-path";
import { routing } from "@/lib/i18n/routing";
import { SESSION_HEADER } from "@/lib/pwa/protocol";

const localize = createMiddleware(routing);
const taxonomyLandingPaths = [
  "/events/city/[slug]",
  "/events/domain/[slug]",
  "/events/type/[slug]",
] as const;
const taxonomyLandingPrefixes = routing.locales.flatMap((locale) =>
  taxonomyLandingPaths.map(
    (path) => `/${locale}${routing.pathnames[path][locale].replace("[slug]", "")}`,
  ),
);
const taxonomySlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function isTaxonomyLanding(path: string) {
  return taxonomyLandingPrefixes.some(
    (prefix) => path.startsWith(prefix) && taxonomySlug.test(path.slice(prefix.length)),
  );
}

/** Locale negotiation and cookie-presence redirects only. No database/API calls. */
export default function proxy(request: NextRequest) {
  const locale = protectedPath(request.nextUrl.pathname);
  const hasSessionCookie = Boolean(
    request.cookies.get("__Host-hec.session_token")?.value ||
    request.cookies.get("hec.session_token")?.value,
  );
  const requestHeaders = new Headers(request.headers);
  // Never trust a client-supplied return path. It is also validated at sign-in.
  requestHeaders.set("x-auth-return-path", request.nextUrl.pathname + request.nextUrl.search);
  if (locale && !hasSessionCookie) {
    const url = new URL(`/${locale}${routing.pathnames["/sign-in"][locale]}`, request.url);
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    const response = NextResponse.redirect(url);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }
  // Next's HTML-limited rendering lets generateMetadata resolve before sending
  // headers. Opt only the public taxonomy routes into it so an alias can return 308.
  // Twitterbot is a recognized token in Next's default HTML-limited agent list.
  if (isTaxonomyLanding(request.nextUrl.pathname)) {
    const agent = requestHeaders.get("user-agent") ?? "";
    requestHeaders.set("user-agent", `${agent} Twitterbot`.trim());
  }
  const response = localize(new NextRequest(request, { headers: requestHeaders }));
  // Card pages are public by their unguessable token, yet personal: never shared-cached.
  const isCardPage = /^\/[a-z]{2}\/(cards|carte)\/[^/]+\/?$/.test(request.nextUrl.pathname);
  if (locale || isCardPage) response.headers.set("Cache-Control", "private, no-store");
  // The service worker never stores a page answered for a session (it may hold
  // per-user content), even an expired one: presence alone is enough to refuse.
  if (hasSessionCookie) response.headers.set(SESSION_HEADER, "1");
  if (locale || /\/(sign-in|connexion|dev|cards|carte)(\/|$)/.test(request.nextUrl.pathname))
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
export const config = {
  matcher: ["/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)"],
};
