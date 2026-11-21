"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { trackServer } from "@/lib/analytics/server";
import { requireUser } from "@/lib/authz";
import { createSafeAction } from "@/lib/safe-action";

/**
 * "Save as PDF": the browser prints the report page. Logged before the print dialog
 * opens, like the Excel export (`report.exported`, format `pdf`).
 */
export const logReportPrintAction = createSafeAction({
  name: "reports.print",
  schema: z.object({ eventId: z.uuid() }),
  guard: requireUser,
  async handler(input) {
    const { logReportPrint } = await import("./export");
    const result = await logReportPrint(input.eventId);
    if (result.ok) trackServer((await headers()).get("dnt"), "report_exported", { format: "pdf" });
    return result;
  },
});
