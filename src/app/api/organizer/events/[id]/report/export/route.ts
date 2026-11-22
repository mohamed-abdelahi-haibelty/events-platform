import { getTranslations } from "next-intl/server";
import { after, connection } from "next/server";
import { z } from "zod";

import { exportReportWorkbook } from "@/features/reports/export";
import { trackServer } from "@/lib/analytics/server";
import { DEFAULT_LOCALE, LOCALES } from "@/lib/config";
import { errorResponse } from "@/lib/errors/http";

const querySchema = z.object({ locale: z.enum(LOCALES).catch(DEFAULT_LOCALE) });

/**
 * An event's participation report as an Excel workbook, for its organizer: aggregated
 * numbers only (the list of people is the registrant export). Attendance sheets exist
 * only with the paid scanning option. The audit row is committed before the file.
 */
export async function GET(
  request: Request,
  context: RouteContext<"/api/organizer/events/[id]/report/export">,
) {
  await connection();
  const { id } = await context.params;
  const url = new URL(request.url);
  const { locale } = querySchema.parse(Object.fromEntries(url.searchParams));
  const errors = await getTranslations({ locale, namespace: "errors" });
  if (!z.uuid().safeParse(id).success)
    return errorResponse("VALIDATION_FAILED", errors("VALIDATION_FAILED"));

  const result = await exportReportWorkbook({ eventId: id, locale });
  if (!result.ok) return errorResponse(result.code, errors(result.code));

  const { bytes, fileName } = result.value;
  const doNotTrack = request.headers.get("dnt");
  after(() => trackServer(doNotTrack, "report_exported", { format: "xlsx" }));
  return new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}
