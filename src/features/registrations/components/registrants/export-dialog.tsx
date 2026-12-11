"use client";

import { DownloadIcon, ShieldCheckIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { REGISTRANTS } from "@/lib/config";
import { cn } from "@/lib/utils";

type Format = "xlsx" | "csv";

type Props = {
  eventId: string;
  /** The list's current filters, exported as shown. */
  query: Record<string, string>;
  /** How many registrants the filters match. */
  matching: number;
  /** Server-built classes for the trigger (the overview shows it as a header button). */
  triggerClassName?: string;
  /** The page's lead action: an ink button instead of a quiet one. */
  prominent?: boolean;
};

/**
 * One "Export" button. Its dialog states the organizer's responsibility, then offers
 * the Excel and CSV files; they are generated on demand by the export route and never
 * stored.
 */
export function ExportDialog({ eventId, query, matching, triggerClassName, prominent }: Props) {
  const t = useTranslations("registrants.export");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const tooLarge = matching > REGISTRANTS.exportMaxRows;
  const filtered = Object.keys(query).length > 0;
  const href = (chosen: Format) =>
    `/api/organizer/events/${eventId}/registrants/export?${new URLSearchParams({
      ...query,
      format: chosen,
      locale,
    })}`;
  // The file comes from a plain download link: say it is on its way, keep the dialog.
  const start = () => setStarted(true);

  return (
    <>
      <Button
        type="button"
        {...(prominent ? { size: "md" as const } : { variant: "ghost" as const })}
        className={cn(!prominent && "bg-card", triggerClassName)}
        onClick={() => {
          setStarted(false);
          setOpen(true);
        }}
      >
        <DownloadIcon aria-hidden />
        {t("button")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t("close")}>
          <DialogTitle className="pe-12 font-display text-h3 font-extrabold">
            {t("title")}
          </DialogTitle>
          <DialogDescription className="flex gap-3 rounded-md bg-brand-sky p-4 text-small font-medium text-foreground">
            <ShieldCheckIcon aria-hidden className="size-5 shrink-0" />
            {t("notice")}
          </DialogDescription>
          <p className="text-small">
            {tooLarge
              ? t("tooLarge", { max: String(REGISTRANTS.exportMaxRows) })
              : filtered
                ? t("rows", { count: matching })
                : t("rowsAll", { count: matching })}
          </p>
          {!tooLarge && matching > 0 ? (
            <div className="flex flex-col gap-2">
              <a
                href={href("xlsx")}
                download
                onClick={start}
                className={buttonVariants({ width: "full" })}
              >
                <DownloadIcon aria-hidden />
                {t("excel")}
              </a>
              <a
                href={href("csv")}
                download
                onClick={start}
                className={buttonVariants({
                  variant: "ghost",
                  width: "full",
                  className: "bg-muted",
                })}
              >
                <DownloadIcon aria-hidden />
                {t("csv")}
              </a>
            </div>
          ) : null}
          <p role="status" className="text-small font-semibold empty:hidden">
            {started ? t("started") : ""}
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
