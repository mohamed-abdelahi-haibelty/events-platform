import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { z } from "zod";

import { calendarEntryFor } from "@/features/events/calendar-entry";
import { buildIcs } from "@/features/events/lib/calendar-export";
import { getPublishedEventBySlug } from "@/features/events/queries";
import { DEFAULT_LOCALE, LOCALES } from "@/lib/config";
import { publicEnv } from "@/lib/env";
import { errorResponse } from "@/lib/errors/http";

const paramsSchema = z.object({ slug: z.string().trim().min(1).max(200) });
const querySchema = z.object({ locale: z.enum(LOCALES).default(DEFAULT_LOCALE) });

/**
 * "Add to calendar" file of a public event (one entry per day, UTC instants). Public,
 * like the page, so no authorization: it reads only the cached public event and
 * runs no query while that cache holds.
 */
export async function GET(request: Request, context: RouteContext<"/api/events/[slug]/ics">) {
  await connection();
  const params = paramsSchema.safeParse(await context.params);
  const query = querySchema.safeParse({
    locale: new URL(request.url).searchParams.get("locale") ?? undefined,
  });
  const locale = query.success ? query.data.locale : DEFAULT_LOCALE;
  const t = await getTranslations({ locale, namespace: "errors" });
  if (!params.success || !query.success)
    return errorResponse("VALIDATION_FAILED", t("VALIDATION_FAILED"));
  const event = await getPublishedEventBySlug(params.data.slug, locale);
  if (!event || event.days.length === 0) return errorResponse("NOT_FOUND", t("NOT_FOUND"));
  const ics = buildIcs(await calendarEntryFor(event, locale), {
    stamp: new Date(),
    host: new URL(publicEnv.NEXT_PUBLIC_APP_URL).host,
  });
  const filename = `${event.slug}.ics`;
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="event.ics"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "public, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
