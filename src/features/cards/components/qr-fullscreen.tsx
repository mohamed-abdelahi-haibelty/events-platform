"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { LockIcon, ScanIcon, SunIcon, WifiOffIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { CheckInStamp } from "@/components/check-in-stamp";

export type EnlargedQr = {
  /** The QR drawing, quiet zone included. */
  size: number;
  path: string;
  name: string;
  /** "English Night · Ven. 20 nov. · 21:00" */
  eventLine: string;
  reference: string;
  checkedInAt: string | null;
  timeZone: string;
};

/** Keeps the screen on while the code is shown, where the browser allows it. */
function useWakeLock(active: boolean): boolean {
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let released = false;
    navigator.wakeLock
      .request("screen")
      .then((sentinel) => {
        if (released) void sentinel.release();
        else {
          lock = sentinel;
          setLocked(true);
          sentinel.addEventListener("release", () => setLocked(false));
        }
      })
      .catch(() => undefined);
    return () => {
      released = true;
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
  return active && locked;
}

const PILL = "inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-caption font-bold";

/**
 * The QR for the door: a full-screen ink view with the code on a 310 px white plate
 * (quiet zone included), the name, the event and the reference. Keeps the screen awake,
 * reminds to raise the brightness, and works offline (everything is already on the
 * page). A modal dialog: focus stays inside; Escape and the close button return.
 */
export function QrFullscreen({ qr }: { qr: EnlargedQr }) {
  const t = useTranslations("cardPage");
  const [open, setOpen] = useState(false);
  const awake = useWakeLock(open);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger className="flex min-h-13.5 w-full items-center justify-center gap-2.5 rounded-full bg-primary px-6 font-display text-body font-extrabold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:min-h-0 lg:flex-col lg:items-start lg:justify-start lg:gap-1 lg:rounded-lg lg:p-4.5 lg:text-start lg:font-sans lg:text-body">
        <span className="flex items-center justify-center lg:mb-3 lg:size-10 lg:rounded-sm lg:bg-brand-lime">
          <ScanIcon aria-hidden className="size-5 text-brand-lime lg:text-foreground" />
        </span>
        <span className="lg:hidden">{t("enlarge")}</span>
        <span className="hidden font-bold lg:inline">{t("actions.enlarge")}</span>
        <span className="hidden text-small font-normal text-on-primary-muted lg:inline">
          {t("actions.enlargeHint")}
        </span>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          data-testid="qr-fullscreen"
          className="fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-primary px-5 pt-[max(--spacing(4),env(safe-area-inset-top))] pb-[max(--spacing(5),env(safe-area-inset-bottom))] text-primary-foreground outline-none motion-reduce:animate-none data-open:animate-in data-open:fade-in-0"
        >
          <div className="flex w-full max-w-md items-center justify-between">
            <DialogPrimitive.Close className="flex size-11 items-center justify-center rounded-sm bg-primary-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-lime">
              <XIcon aria-hidden className="size-5" />
              <span className="sr-only">{t("qr.close")}</span>
            </DialogPrimitive.Close>
            <span className={`${PILL} bg-brand-lime text-foreground`}>
              <SunIcon aria-hidden className="size-4" />
              {t("qr.brightnessPill")}
            </span>
          </div>
          <div className="flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
            <DialogPrimitive.Title className="font-display text-h2 font-extrabold">
              {t("qr.title")}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="-mt-3 text-small text-on-primary-muted">
              {t("qr.distance")}
            </DialogPrimitive.Description>
            <div
              dir="ltr"
              data-testid="qr-plate"
              className="aspect-square w-full max-w-77.5 rounded-xl bg-white p-2 motion-safe:animate-qr-ring"
            >
              <svg
                viewBox={`0 0 ${qr.size} ${qr.size}`}
                shapeRendering="crispEdges"
                className="block size-full"
                role="img"
                aria-label={t("qr.label")}
              >
                <rect width={qr.size} height={qr.size} fill="white" />
                <path d={qr.path} fill="black" />
              </svg>
            </div>
            {qr.checkedInAt ? <CheckInStamp at={qr.checkedInAt} timeZone={qr.timeZone} /> : null}
            <p className="mt-2 font-display text-h2 font-extrabold">{qr.name}</p>
            <p className="-mt-3 text-small text-on-primary-muted">{qr.eventLine}</p>
            <p
              dir="ltr"
              className="flex gap-1.5 rounded-sm bg-primary-foreground/10 px-3.5 py-1.5 text-small font-extrabold tabular-nums"
            >
              <span>{t("referencePrefix")}</span>
              <span>{qr.reference}</span>
            </p>
            <p className="sr-only">{t("qr.brightness")}</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <span className={`${PILL} bg-primary-foreground/10`}>
              <WifiOffIcon aria-hidden className="size-4 text-brand-lime" />
              {t("qr.offline")}
            </span>
            {awake ? (
              <span className={`${PILL} bg-primary-foreground/10`} data-testid="qr-awake">
                <LockIcon aria-hidden className="size-4 text-brand-lime" />
                {t("qr.awake")}
              </span>
            ) : null}
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
