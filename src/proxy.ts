import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { protectedPath } from "@/lib/auth/protected-path";
import { publicEnv, serverEnv } from "@/lib/env";
import {
  COMING_SOON_PATH,
  LAUNCH_ACCESS_COOKIE,
  LAUNCH_ACCESS_MAX_AGE_SECONDS,
  LAUNCH_ACCESS_PARAM,
  comingSoonLocale,
  decideLaunchGate,
} from "@/lib/launch-gate";
import { routing } from "@/lib/i18n/routing";
import { SESSION_HEADER } from "@/lib/pwa/protocol";
import { documentCsp } from "@/lib/security-headers";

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

/**
 * Pre-launch gate: the access link stores the device cookie; anyone without it sees the
 * coming-soon page at the address they asked for. Responses are private, unindexed, and
 * carry the session marker so the service worker never stores them as public pages.
 */
async function launchGate(request: NextRequest): Promise<NextResponse | null> {
  const decision = await decideLaunchGate({
    key: serverEnv.LAUNCH_ACCESS_KEY,
    cookie: request.cookies.get(LAUNCH_ACCESS_COOKIE)?.value,
    param: request.nextUrl.searchParams.get(LAUNCH_ACCESS_PARAM),
  });
  if (decision.kind === "open") return null;
  let response: NextResponse;
  if (decision.kind === "grant") {
    const url = request.nextUrl.clone();
    url.searchParams.delete(LAUNCH_ACCESS_PARAM);
    response = NextResponse.redirect(url);
    response.cookies.set(LAUNCH_ACCESS_COOKIE, decision.token, {
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: LAUNCH_ACCESS_MAX_AGE_SECONDS,
    });
  } else {
    const locale = comingSoonLocale(
      request.nextUrl.pathname,
      request.cookies.get("NEXT_LOCALE")?.value,
    );
    response = NextResponse.rewrite(new URL(`/${locale}${COMING_SOON_PATH}`, request.url));
  }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set(SESSION_HEADER, "1");
  return response;
}

/** Pre-launch gate, locale negotiation and cookie-presence redirects. No database/API calls. */
export default async function proxy(request: NextRequest) {
  const gated = await launchGate(request);
  if (gated) return gated;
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
  // Card pages are public by their unguessable token, yet personal: never shared-cached.
  const isCardPage = /^\/[a-z]{2}\/(cards|carte)\/[^/]+\/?$/.test(request.nextUrl.pathname);
  const privateDocument = Boolean(locale || isCardPage);
  const policy = privateDocument
    ? documentCsp({
        nonce: Buffer.from(crypto.randomUUID()).toString("base64"),
        development: process.env.NODE_ENV === "development",
        sentryDsn: publicEnv.NEXT_PUBLIC_SENTRY_DSN,
        posthogHost: publicEnv.NEXT_PUBLIC_POSTHOG_HOST,
      })
    : null;
  // Next uses this request header to put the nonce on the scripts it renders.
  requestHeaders.delete("Content-Security-Policy");
  if (policy) requestHeaders.set("Content-Security-Policy", policy);
  const response = localize(new NextRequest(request, { headers: requestHeaders }));
  if (policy) {
    response.headers.set(
      serverEnv.APP_ENV === "preview"
        ? "Content-Security-Policy-Report-Only"
        : "Content-Security-Policy",
      policy,
    );
    response.headers.set("Cache-Control", "private, no-store");
  }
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
