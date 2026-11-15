import { ArrowUpRightIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { publicEnv } from "@/lib/env";

/** Optional, static credit for participant-facing pages. */
export async function DeveloperCredit() {
  const url = publicEnv.NEXT_PUBLIC_DEVELOPER_URL;
  if (!url) return null;
  const t = await getTranslations("developerCredit");

  // Below the fold on every page: content-visibility defers its rendering, so Arabic
  // pages fetch the Latin name's font (Inter) only when the credit is scrolled near,
  // not next to the cover image. The intrinsic size matches its rendered height.
  return (
    <div className="mx-auto flex w-full max-w-content justify-center px-3 pt-6 [contain-intrinsic-size:auto_68px] [content-visibility:auto]">
      <a
        href={url}
        target="_blank"
        rel="noopener"
        aria-label={t("label", { name: t("name") })}
        className="group inline-flex min-h-11 items-center gap-1.5 rounded-sm px-1 text-small whitespace-nowrap text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span>{t("prefix")} </span>
        <b
          dir="ltr"
          className="developer-credit-name font-bold text-foreground underline decoration-brand-lime decoration-3 underline-offset-3 group-hover:decoration-4"
        >
          {t("name")}
        </b>
        <ArrowUpRightIcon
          aria-hidden
          className="size-3.5 shrink-0 text-foreground rtl:-scale-x-100"
        />
      </a>
    </div>
  );
}
