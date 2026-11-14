import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { protectedPath } from "@/lib/auth/protected-path";
import { routing } from "@/lib/i18n/routing";

const localize = createMiddleware(routing);
/** Locale negotiation and cookie-presence redirects only. No database/API calls. */
export default function proxy(request: NextRequest) {
  const locale = protectedPath(request.nextUrl.pathname);
  const requestHeaders = new Headers(request.headers);
  // Never trust a client-supplied return path. It is also validated at sign-in.
  requestHeaders.set("x-auth-return-path", request.nextUrl.pathname + request.nextUrl.search);
  if (
    locale &&
    !request.cookies.get("__Host-hec.session_token")?.value &&
    !request.cookies.get("hec.session_token")?.value
  ) {
    const url = new URL(`/${locale}${routing.pathnames["/sign-in"][locale]}`, request.url);
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    const response = NextResponse.redirect(url);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }
  const response = localize(new NextRequest(request, { headers: requestHeaders }));
  if (locale) response.headers.set("Cache-Control", "private, no-store");
  if (locale || /\/(sign-in|connexion|dev|cards)(\/|$)/.test(request.nextUrl.pathname))
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
export const config = {
  matcher: ["/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)"],
};
