import { CheckIcon, QrCodeIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { cn } from "@/lib/utils";

import type { PaidOption } from "../lib/status";

// A floating card: the popover elevation, the one shadow the system allows.
const SHADOW = "shadow-popover";

/**
 * A small, decorative picture of what the option gives participants: the card with its
 * QR code (and the green tick of a scan), or a card in the organizer's own colours. The
 * sample names are the ones the card template previews use.
 */
export async function OptionArt({ option, className }: { option: PaidOption; className?: string }) {
  const t = await getTranslations("cardTemplates.sample");
  const name = `${t("firstName")} ${t("lastName")}`;
  if (option === "qr_scan")
    return (
      <div aria-hidden className={cn("relative h-32 w-48 shrink-0", className)}>
        <div
          className={cn(
            "absolute inset-x-2 top-1 flex -rotate-3 flex-col gap-1.5 rounded-lg bg-card p-3",
            SHADOW,
          )}
        >
          <span className="truncate text-[11px] font-semibold text-muted-foreground">
            {t("title")}
          </span>
          <span className="flex items-end justify-between gap-2">
            <span className="flex min-w-0 flex-col">
              <b className="truncate font-display text-sm font-extrabold">{name}</b>
              <span className="truncate text-[11px] text-muted-foreground">{t("type")}</span>
            </span>
            <QrCodeIcon className="size-14 shrink-0" strokeWidth={1.6} />
          </span>
        </div>
        <span className="absolute end-0 bottom-0 flex size-10 items-center justify-center rounded-full bg-brand-green text-white ring-4 ring-brand-sky">
          <CheckIcon className="size-5" strokeWidth={3} />
        </span>
      </div>
    );
  return (
    <div aria-hidden className={cn("relative h-32 w-48 shrink-0", className)}>
      <div className={cn("absolute inset-x-2 top-1 rotate-3 overflow-hidden rounded-lg", SHADOW)}>
        <div className="flex h-10 items-center gap-2 bg-foreground px-3">
          <span className="size-5 rounded-full bg-brand-peach" />
          <span className="truncate text-[11px] font-bold text-white">{t("organizer")}</span>
        </div>
        <div className="flex flex-col gap-0.5 bg-card px-3 py-2.5">
          <b className="truncate font-display text-sm font-extrabold">{name}</b>
          <span className="truncate text-[11px] text-muted-foreground">{t("title")}</span>
        </div>
      </div>
      <span className="absolute start-3 bottom-0 flex gap-1">
        {["bg-foreground", "bg-brand-lime", "bg-card"].map((swatch) => (
          <span
            key={swatch}
            className={cn("size-5 rounded-full ring-2 ring-brand-peach", swatch)}
          />
        ))}
      </span>
    </div>
  );
}
