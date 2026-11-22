import "server-only";

import { format as formatDate } from "date-fns";
import { TZDate } from "@date-fns/tz";

import { writeAudit } from "@/lib/audit";
import type { Locale } from "@/lib/config";
import { fail, ok, type Result } from "@/lib/errors/result";

import { authorizeReport, loadReportView } from "./queries";

export const REPORT_EXPORT_FORMATS = ["xlsx", "pdf"] as const;
export type ReportExportFormat = (typeof REPORT_EXPORT_FORMATS)[number];

/** One audit row per export, committed before any byte of the export exists. */
async function auditExport(
  actor: { userId: string; role: "user" | "admin" },
  eventId: string,
  format: ReportExportFormat,
) {
  const { db } = await import("@/db");
  await db.transaction((tx) =>
    writeAudit(tx, {
      actorId: actor.userId,
      actorRole: actor.role,
      action: "report.exported",
      entityType: "event",
      entityId: eventId,
      metadata: { format },
    }),
  );
}

/**
 * The report as an Excel workbook: authorize, read, write the audit row, then build
 * the file (on demand, never stored). A failed audit write throws before the file.
 */
export async function exportReportWorkbook({
  eventId,
  locale,
}: {
  eventId: string;
  locale: Locale;
}): Promise<Result<{ bytes: Uint8Array; fileName: string }, "FORBIDDEN">> {
  const actor = await authorizeReport(eventId);
  if (!actor) return fail("FORBIDDEN");
  const view = await loadReportView(eventId, locale);
  if (!view) return fail("FORBIDDEN");
  await auditExport(actor, eventId, "xlsx");
  const [{ reportSheets }, { xlsxWorkbook }] = await Promise.all([
    import("./workbook"),
    import("@/features/registrations/lib/spreadsheet"),
  ]);
  const bytes = xlsxWorkbook(await reportSheets(view, locale), { rightToLeft: locale === "ar" });
  const day = formatDate(new TZDate(view.now, view.event.timeZone), "yyyy-MM-dd");
  return ok({ bytes, fileName: `${view.event.slug}-report-${day}.xlsx` });
}

/** The print (PDF) version is rendered by the browser; opening it is logged the same way. */
export async function logReportPrint(eventId: string): Promise<Result<null, "FORBIDDEN">> {
  const actor = await authorizeReport(eventId);
  if (!actor) return fail("FORBIDDEN");
  await auditExport(actor, eventId, "pdf");
  return ok(null);
}
