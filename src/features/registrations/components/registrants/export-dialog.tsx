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
};

/**
 * Excel and CSV exports. The dialog states the organizer's responsibility before the
 * download; the file is generated on demand by the export route and never stored.
 */
export function ExportDialog({ eventId, query, matching }: Props) {
  const t = useTranslations("registrants.export");
  const locale = useLocale();
  const [format, setFormat] = useState<Format | null>(null);
  const tooLarge = matching > REGISTRANTS.exportMaxRows;
  const href = (chosen: Format) =>
    `/api/organizer/events/${eventId}/registrants/export?${new URLSearchParams({
      ...query,
      format: chosen,
      locale,
    })}`;

  return (
    <>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" className="bg-card" onClick={() => setFormat("csv")}>
          <DownloadIcon aria-hidden />
          {t("csv")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="bg-primary text-primary-foreground"
          onClick={() => setFormat("xlsx")}
        >
          <DownloadIcon aria-hidden />
          {t("excel")}
        </Button>
      </div>
      <Dialog open={format !== null} onOpenChange={(next) => !next && setFormat(null)}>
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
              : t("rows", { count: matching })}
          </p>
          {format && !tooLarge && matching > 0 ? (
            <a
              href={href(format)}
              download
              onClick={() => window.setTimeout(() => setFormat(null), 0)}
              className={cn(buttonVariants({ width: "full" }))}
            >
              <DownloadIcon aria-hidden />
              {format === "xlsx" ? t("excel") : t("csv")}
            </a>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
