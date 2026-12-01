"use client";

import { CalendarIcon, DownloadIcon, PrinterIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import { notify } from "@/components/notify";
import { buttonVariants } from "@/components/ui/button-variants";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { CARD_IMAGE } from "@/lib/cards/geometry";

import { type EnlargedQr, QrFullscreen } from "./qr-fullscreen";

type Props = {
  /** The enlarged code for the door when available. */
  qr: EnlargedQr | null;
  icsHref: string;
  imageName: string;
};

/** Device-only preference: the ink-saving print variant. */
const ECO_KEY = "hec:card-print-eco";

const TILE =
  "flex min-h-18 flex-col items-center justify-center gap-1.5 rounded-lg bg-card px-2 py-3 text-small font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 lg:items-start lg:justify-start lg:gap-1 lg:p-4.5 lg:text-start lg:text-body";
const ICON =
  "flex items-center justify-center lg:mb-3 lg:size-10 lg:rounded-sm lg:bg-background [&>svg]:size-5";
const HINT = "hidden text-small font-normal text-muted-foreground lg:block";

function readEco(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ECO_KEY) === "1";
  } catch {
    return false;
  }
}

function writeEco(eco: boolean) {
  try {
    if (eco) window.localStorage.setItem(ECO_KEY, "1");
    else window.localStorage.removeItem(ECO_KEY);
  } catch {
    // Storage blocked (private mode): the choice lasts for this page only.
  }
}

/** Render the existing card as a PNG file, preserving the shape of an edited design. */
async function renderCardImage(name: string): Promise<File> {
  const node = document.querySelector<HTMLElement>("[data-testid='registration-card']");
  if (!node) throw new Error("Card not found");
  const { toBlob } = await import("html-to-image");
  const { offsetWidth, offsetHeight, dataset } = node;
  const width = dataset.orientation === "landscape" ? CARD_IMAGE.height : CARD_IMAGE.width;
  const height = dataset.orientation
    ? Math.round((width * offsetHeight) / offsetWidth)
    : CARD_IMAGE.height;
  const options = {
    pixelRatio: 1,
    canvasWidth: width,
    canvasHeight: height,
    style: { filter: "none" },
    // A cover that cannot be read (CORS, offline) is left blank instead of failing.
    imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
  };
  // Safari (every iPhone browser) leaves images out of the first drawing until they
  // have decoded: a first pass warms them.
  if (/AppleWebKit/.test(navigator.userAgent) && !/Chrome|Android/.test(navigator.userAgent))
    await toBlob(node, options);
  const blob = await toBlob(node, options);
  if (!blob) throw new Error("Card image is empty");
  return new File([blob], name, { type: "image/png" });
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * Phones get the share sheet ("Save image" on iPhone, which ignores downloads of
 * generated files); computers, and phones without file sharing, a download.
 * `retry`: the browser no longer counts the tap (the image took too long), so the
 * next tap must share the file already made.
 */
async function saveCardImage(file: File): Promise<"done" | "retry"> {
  const phone = window.matchMedia("(pointer: coarse)").matches;
  if (!phone || !navigator.canShare?.({ files: [file] })) {
    downloadFile(file);
    return "done";
  }
  try {
    await navigator.share({ files: [file] });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "done";
    if (error instanceof DOMException && error.name === "NotAllowedError") return "retry";
    throw error;
  }
  return "done";
}

/**
 * The card's actions: enlarge the QR for the door, print (A4 sheet with the card at real
 * size, optional ink saving), save as an image and add to a calendar. A row of three
 * tiles under a full-width button on phones; a 2 × 2 grid of described tiles on desktop.
 */
export function CardActions({ qr, icsHref, imageName }: Props) {
  const t = useTranslations("cardPage");
  const [busy, setBusy] = useState(false);
  // An image made but not yet shared: the next tap shares it at once.
  const [ready, setReady] = useState<File | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  // Read once on the client; the switch only renders once the sheet is open.
  const [eco, setEco] = useState(readEco);
  const ecoId = useId();

  // The print stylesheet reads the choice from the root, so the browser's own print
  // command (Ctrl+P) honours it too.
  useEffect(() => {
    const root = document.documentElement;
    if (eco) root.dataset.printEco = "";
    else delete root.dataset.printEco;
    return () => {
      delete root.dataset.printEco;
    };
  }, [eco]);

  return (
    <div className="grid grid-cols-3 gap-2.5 lg:grid-cols-2 lg:gap-4 print:hidden">
      {qr ? (
        <div className="col-span-3 lg:col-span-1">
          <QrFullscreen qr={qr} />
        </div>
      ) : null}
      <Dialog open={printOpen} onOpenChange={setPrintOpen}>
        <button type="button" className={TILE} onClick={() => setPrintOpen(true)}>
          <span className={ICON}>
            <PrinterIcon aria-hidden />
          </span>
          {t("print")}
          <span className={HINT}>{t("actions.printHint")}</span>
        </button>
        <DialogContent closeLabel={t("qr.close")}>
          <DialogTitle className="pe-12 font-display text-h3 font-extrabold">
            {t("printSheet.title")}
          </DialogTitle>
          <DialogDescription>{t("printSheet.intro")}</DialogDescription>
          <div className="flex items-center justify-between gap-4 rounded-md bg-muted p-4">
            <label htmlFor={ecoId} className="flex flex-col gap-0.5">
              <span className="text-small font-semibold">{t("printSheet.eco")}</span>
              <span className="text-caption text-muted-foreground">{t("printSheet.ecoHint")}</span>
            </label>
            <Switch
              id={ecoId}
              checked={eco}
              onCheckedChange={(checked) => {
                setEco(checked);
                writeEco(checked);
              }}
            />
          </div>
          <button
            type="button"
            className={buttonVariants({ width: "full" })}
            onClick={() => {
              setPrintOpen(false);
              // After the sheet has closed, so it is not printed.
              window.setTimeout(() => window.print(), 250);
            }}
          >
            <PrinterIcon aria-hidden />
            {t("printSheet.action")}
          </button>
        </DialogContent>
      </Dialog>
      <button
        type="button"
        className={TILE}
        disabled={busy}
        aria-busy={busy}
        onClick={() => {
          setBusy(true);
          (ready ? Promise.resolve(ready) : renderCardImage(imageName))
            .then(async (file) => setReady((await saveCardImage(file)) === "retry" ? file : null))
            .catch(() => {
              setReady(null);
              notify.error(t("imageFailed"));
            })
            .finally(() => setBusy(false));
        }}
      >
        <span className={ICON}>
          <DownloadIcon aria-hidden />
        </span>
        {ready ? (
          <span>{t("imageReady")}</span>
        ) : (
          <>
            <span className="lg:hidden">{t("image")}</span>
            <span className="hidden lg:inline">{t("actions.image")}</span>
          </>
        )}
        <span className={HINT}>{t("actions.imageHint")}</span>
      </button>
      <a href={icsHref} download className={TILE}>
        <span className={ICON}>
          <CalendarIcon aria-hidden />
        </span>
        <span className="lg:hidden">{t("calendar")}</span>
        <span className="hidden lg:inline">{t("actions.calendar")}</span>
        <span className={HINT}>{t("actions.calendarHint")}</span>
      </a>
    </div>
  );
}
