"use client";

import { PrinterIcon } from "lucide-react";
import { useTransition } from "react";

import { notify } from "@/components/notify";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Locale } from "@/lib/config";
import { cn } from "@/lib/utils";

import { logReportPrintAction } from "../actions";

/**
 * "Save as PDF": logs the export, then opens the browser's print dialog on the
 * print-optimised page (the browser renders Arabic and saves the PDF).
 */
export function PrintButton({
  eventId,
  locale,
  label,
  failed,
}: {
  eventId: string;
  locale: Locale;
  label: string;
  failed: string;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-busy={pending}
      className={cn(buttonVariants({ size: "md" }))}
      onClick={() =>
        startTransition(async () => {
          const result = await logReportPrintAction({ eventId }, locale);
          if (result.ok) window.print();
          else notify.error(failed);
        })
      }
    >
      <PrinterIcon aria-hidden />
      {label}
    </button>
  );
}
