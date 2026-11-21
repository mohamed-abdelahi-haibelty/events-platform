import "server-only";

import { format as formatDate } from "date-fns";
import { TZDate } from "@date-fns/tz";

import { writeAudit } from "@/lib/audit";
import { REGISTRANTS, type Locale } from "@/lib/config";
import { fail, ok, type Result } from "@/lib/errors/result";

import {
  auditFilters,
  cellText,
  columnLabel,
  type CellLabels,
  type ColumnLabels,
  type RegistrantFilters,
} from "./lib/registrants";
import {
  authorizeRegistrants,
  countRegistrants,
  countScanDuplicates,
  getRegistrantColumns,
  getRegistrantEvent,
  registrantChunks,
} from "./registrants";

export const EXPORT_FORMATS = ["xlsx", "csv"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_CONTENT_TYPES: Record<ExportFormat, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
};

export type ExportLabels = {
  columns: ColumnLabels;
  cells: CellLabels;
  sheetName: string;
  duplicateScans: string;
};

export type RegistrantExport = {
  stream: ReadableStream<Uint8Array>;
  fileName: string;
  rowCount: number;
};

/**
 * Exports an event's registrants with the list's projection and filters. Order of
 * operations is the guarantee: authorize, count (refusing beyond the row limit), write
 * the audit row and commit it, and only then build the stream. A failed audit write
 * throws before any byte exists. The file is generated on demand, never stored.
 */
export async function exportRegistrants({
  eventId,
  format,
  filters,
  locale,
  labels,
  now,
}: {
  eventId: string;
  format: ExportFormat;
  filters: RegistrantFilters;
  locale: Locale;
  labels: ExportLabels;
  now: Date;
}): Promise<Result<RegistrantExport, "FORBIDDEN" | "EXPORT_TOO_LARGE">> {
  const access = await authorizeRegistrants(eventId);
  if (!access) return fail("FORBIDDEN");
  const { db } = await import("@/db");
  const event = await getRegistrantEvent(db, eventId, locale);
  if (!event) return fail("FORBIDDEN");
  const query = { eventId, filters, timeZone: event.timeZone, locale };
  const rowCount = await countRegistrants(db, query);
  if (rowCount > REGISTRANTS.exportMaxRows) return fail("EXPORT_TOO_LARGE");

  await db.transaction((tx) =>
    writeAudit(tx, {
      actorId: access.userId,
      actorRole: access.role,
      action: "registrants.exported",
      entityType: "event",
      entityId: eventId,
      metadata: { count: rowCount, format, filters: auditFilters(filters) },
    }),
  );

  const columns = await getRegistrantColumns(db, eventId);
  const context = {
    locale,
    contentLocale: event.contentLocale,
    timeZone: event.timeZone,
    dayCount: event.dayCount,
    labels: labels.cells,
  };
  const includeScanDuplicates = event.qrEnabled || (await countScanDuplicates(db, eventId)) > 0;
  const header = columns.map((column) => columnLabel(column, labels.columns, context));
  if (includeScanDuplicates) header.push(labels.duplicateScans);
  async function* pages() {
    for await (const chunk of registrantChunks(db, {
      ...query,
      max: rowCount,
      includeScanDuplicates,
    }))
      yield chunk.map((row) => {
        const cells = columns.map((column) => cellText(row, column, context));
        if (includeScanDuplicates) cells.push(String(row.duplicateScans ?? 0));
        return cells;
      });
  }
  // The spreadsheet writer is loaded only by an export.
  const { csvStream, xlsxStream } = await import("./lib/spreadsheet");
  const stream =
    format === "xlsx"
      ? xlsxStream({ name: labels.sheetName, header, rightToLeft: locale === "ar" }, pages())
      : csvStream(header, pages());
  const day = formatDate(new TZDate(now, event.timeZone), "yyyy-MM-dd");
  return ok({ stream, fileName: `${event.slug}-${day}.${format}`, rowCount });
}
