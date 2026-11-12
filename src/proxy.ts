import createMiddleware from "next-intl/middleware";

import { routing } from "@/lib/i18n/routing";

/**
 * Locale negotiation only (cookie → Accept-Language → French) and the redirect from
 * unprefixed URLs such as `/` to their locale. Never the security boundary, never a
 * database or API call.
 */
export default createMiddleware(routing);

export const config = {
  // Pages only: not /api, Next.js internals, Vercel internals, or any file with an
  // extension (static assets, images, the service worker, the manifest, icons).
  matcher: ["/((?!api(?:/|$)|_next/|_vercel/|.*\\..*).*)"],
};
