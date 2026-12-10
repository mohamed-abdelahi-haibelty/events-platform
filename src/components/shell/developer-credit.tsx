import { ArrowUpRightIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { publicEnv } from "@/lib/env";

export const COMPANY_URL = "https://www.hec.mr/";

/** Static footer for participant-facing pages: copyright, then the optional developer credit. */
export async function DeveloperCredit() {
  const url = publicEnv.NEXT_PUBLIC_DEVELOPER_URL;
  const t = await getTranslations("developerCredit");
  const c = await getTranslations("copyright");

  // Below the fold on every page: content-visibility defers its rendering, so Arabic
  // pages fetch the Latin names' font (Inter) only when the footer is scrolled near,
  // not next to the cover image. The intrinsic size is the content box (one or two 44px
  // rows; the top padding comes on top): any other value shifts the page when the footer
  // renders, and a tap during the shift lands beside its target.
  return (
    <div
      className={`mx-auto flex w-full max-w-content flex-col items-center px-3 pt-6 [content-visibility:auto] ${url ? "[contain-intrinsic-size:auto_88px]" : "[contain-intrinsic-size:auto_44px]"}`}
    >
      {/* One inline sentence (not flex items): the suffix's period stays against the name
          and the sentence wraps between words, within the same 44px row. */}
      <p className="flex min-h-11 items-center justify-center text-center text-small text-muted-foreground">
        <span>
          <span dir="ltr">{c("prefix")}</span>{" "}
          <a
            href={COMPANY_URL}
            target="_blank"
            rel="noopener"
            aria-label={c("label", { name: c("name") })}
            className="inline-flex items-center gap-0.5 rounded-sm text-foreground underline underline-offset-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span dir="ltr">{c("name")}</span>
            <ArrowUpRightIcon aria-hidden className="size-3.5 shrink-0 rtl:-scale-x-100" />
          </a>
          <span>{c("suffix")}</span>
        </span>
      </p>
      {url ? (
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
      ) : null}
    </div>
  );
}
