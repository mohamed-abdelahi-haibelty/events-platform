"use client";

import { CircleHelpIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** What "Registered" and "Present" mean, one tap away instead of a line on every visit. */
export function StatusLegend() {
  const t = useTranslations("registrants");
  return (
    <Popover>
      <PopoverTrigger
        aria-label={t("legendButton")}
        className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <CircleHelpIcon aria-hidden className="size-5" />
      </PopoverTrigger>
      <PopoverContent align="start" className="p-3.5 text-small">
        {t("legend")}
      </PopoverContent>
    </Popover>
  );
}
