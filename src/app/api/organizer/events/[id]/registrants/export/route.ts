import { getTranslations } from "next-intl/server";
import { after, connection } from "next/server";
import { z } from "zod";

import { parseRegistrantFilters, rowCountBucket } from "@/features/registrations/lib/registrants";
import {
  EXPORT_CONTENT_TYPES,
  EXPORT_FORMATS,
  exportRegistrants,
} from "@/features/registrations/registrant-export";
import { getRegistrantLabels } from "@/features/registrations/registrant-labels";
import { trackServer } from "@/lib/analytics/server";
import { DEFAULT_LOCALE, LOCALES } from "@/lib/config";
import { errorResponse } from "@/lib/errors/http";

const querySchema = z.object({
  format: z.enum(EXPORT_FORMATS),
  locale: z.enum(LOCALES).catch(DEFAULT_LOCALE),
});

/**
 * An event's registrants as an Excel or CSV file, for its organizer: the list's
 * projection and filters, streamed in bounded chunks. The audit row is committed
 * before the first byte; if it cannot be written the request fails and no file exists.
 */
export async function GET(
  request: Request,
  context: RouteContext<"/api/organizer/events/[id]/registrants/export">,
) {
  await connection();
  const { id } = await context.params;
  const url = new URL(request.url);
  const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
  const locale = parsed.success ? parsed.data.locale : DEFAULT_LOCALE;
  const errors = await getTranslations({ locale, namespace: "errors" });
  if (!parsed.success || !z.uuid().safeParse(id).success)
    return errorResponse("VALIDATION_FAILED", errors("VALIDATION_FAILED"));

  const { format } = parsed.data;
  const result = await exportRegistrants({
    eventId: id,
    format,
    filters: parseRegistrantFilters(Object.fromEntries(url.searchParams)),
    locale,
    labels: await getRegistrantLabels(locale),
    now: new Date(),
  });
  if (!result.ok) {
    return errorResponse(result.code, errors(result.code));
  }

  const { stream, fileName, rowCount } = result.value;
  const doNotTrack = request.headers.get("dnt");
  after(() =>
    trackServer(doNotTrack, "registrants_exported", { format, rows: rowCountBucket(rowCount) }),
  );
  return new Response(stream, {
    headers: {
      "Content-Type": EXPORT_CONTENT_TYPES[format],
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
