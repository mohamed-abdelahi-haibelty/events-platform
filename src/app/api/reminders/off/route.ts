import { connection } from "next/server";

import { turnOffRemindersByLink } from "@/features/registrations/reminder-opt-out";
import { optOutSecret } from "@/features/registrations/reminders";
import type { OptOutStatus } from "@/features/registrations/lib/opt-out-status";
import { clientAddress } from "@/lib/auth/request-protection";
import { DEFAULT_LOCALE, type Locale, REMINDERS } from "@/lib/config";
import { getPathname } from "@/lib/i18n/navigation";
import { consumeRateLimit, rateLimitKey } from "@/lib/rate-limit";

function landing(request: Request, locale: Locale, status: OptOutStatus) {
  const path = getPathname({
    locale,
    href: { pathname: "/reminders/off/[status]", params: { status } },
  });
  return new Response(null, {
    status: 303,
    headers: {
      Location: new URL(path, request.url).href,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
      "Referrer-Policy": "no-referrer",
    },
  });
}

/**
 * The reminder email's one-click "turn off reminders" link (no login): the signed token
 * names the user. Rate-limited per address; the outcome page is static.
 */
export async function GET(request: Request) {
  await connection();
  const { db } = await import("@/db");
  const allowed = await consumeRateLimit(
    db,
    rateLimitKey("reminders-off-ip", clientAddress(request.headers), optOutSecret()),
    REMINDERS.optOutPerIpPerHour,
    3600,
  );
  if (!allowed.allowed) return landing(request, DEFAULT_LOCALE, "limited");
  const token = new URL(request.url).searchParams.get("token") ?? "";
  const outcome = await turnOffRemindersByLink(db, token);
  return landing(request, outcome.locale ?? DEFAULT_LOCALE, outcome.status);
}
