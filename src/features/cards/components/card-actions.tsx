"use client";

import { CalendarIcon, DownloadIcon, PrinterIcon, ScanIcon, SunIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { notify } from "@/components/notify";
import { buttonVariants } from "@/components/ui/button-variants";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type Props = {
  /** The QR drawing (valid cards only): the enlarged view for the door. */
  qr: { size: number; path: string } | null;
  icsHref: string;
  imageName: string;
};

const TILE =
  "flex min-h-18 flex-col items-center justify-center gap-1.5 rounded-lg bg-card px-2 py-3 text-small font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Keeps the screen on while the enlarged code is shown, where the browser allows it. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let released = false;
    navigator.wakeLock
      .request("screen")
      .then((sentinel) => {
        if (released) void sentinel.release();
        else lock = sentinel;
      })
      .catch(() => undefined);
    return () => {
      released = true;
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

async function downloadCardImage(name: string) {
  const node = document.querySelector<HTMLElement>("[data-testid='registration-card']");
  if (!node) throw new Error("Card not found");
  const { toPng } = await import("html-to-image");
  const url = await toPng(node, {
    pixelRatio: 3,
    // A cover that cannot be read (CORS, offline) is left blank instead of failing.
    imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
  });
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}

/**
 * The card's actions: enlarge the QR for the door (wake lock + brightness hint), print
 * (A6 print styles), save as an image (rendered in the browser, nothing stored) and
 * add to a calendar.
 */
export function CardActions({ qr, icsHref, imageName }: Props) {
  const t = useTranslations("cardPage");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useWakeLock(open);

  return (
    <div className="flex flex-col gap-2.5 print:hidden">
      {qr ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <button
            type="button"
            className={buttonVariants({ width: "full" })}
            onClick={() => setOpen(true)}
          >
            <ScanIcon aria-hidden className="text-brand-lime" />
            {t("enlarge")}
          </button>
          <DialogContent closeLabel={t("qr.close")} className="items-center text-center">
            <DialogTitle className="font-display text-h3 font-extrabold">
              {t("qr.title")}
            </DialogTitle>
            <div className="w-full max-w-sm rounded-lg bg-card p-3" dir="ltr">
              <svg
                viewBox={`0 0 ${qr.size} ${qr.size}`}
                shapeRendering="crispEdges"
                className="block h-auto w-full"
                aria-hidden
              >
                <rect width={qr.size} height={qr.size} fill="white" />
                <path d={qr.path} fill="black" />
              </svg>
            </div>
            <DialogDescription className="flex items-center gap-2 text-small font-medium text-muted-foreground">
              <SunIcon aria-hidden className="size-5 shrink-0" />
              {t("qr.brightness")}
            </DialogDescription>
          </DialogContent>
        </Dialog>
      ) : null}
      <div className="grid grid-cols-3 gap-2.5">
        <button type="button" className={TILE} onClick={() => window.print()}>
          <PrinterIcon aria-hidden className="size-5" />
          {t("print")}
        </button>
        <button
          type="button"
          className={TILE}
          disabled={busy}
          aria-busy={busy}
          onClick={() => {
            setBusy(true);
            downloadCardImage(imageName)
              .catch(() => notify.error(t("imageFailed")))
              .finally(() => setBusy(false));
          }}
        >
          <DownloadIcon aria-hidden className="size-5" />
          {t("image")}
        </button>
        <a href={icsHref} download className={TILE}>
          <CalendarIcon aria-hidden className="size-5" />
          {t("calendar")}
        </a>
      </div>
    </div>
  );
}
