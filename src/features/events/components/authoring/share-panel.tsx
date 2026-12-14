import { DownloadIcon, MessageCircleIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button-variants";
import { qrPath, qrSvgFile } from "@/lib/qr/matrix";
import { cn } from "@/lib/utils";

import { shareTargets, withShareSource } from "../../lib/share";

/**
 * "Share your event", once it is published: the public link, WhatsApp, and a QR code of
 * the link to print on posters (downloaded as an SVG file, sharp at any size).
 */
export async function SharePanel({
  title,
  canonicalUrl,
  slug,
}: {
  title: string;
  canonicalUrl: string;
  slug: string;
}) {
  const t = await getTranslations("eventEditor.share");
  const link = withShareSource(canonicalUrl, "copy");
  const qrUrl = withShareSource(canonicalUrl, "qr");
  const { size, path } = qrPath(qrUrl);
  const file = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvgFile(qrUrl))}`;
  return (
    <section
      aria-labelledby="share-panel"
      className="flex flex-col gap-3 rounded-lg bg-card p-4 lg:flex-row lg:items-start lg:gap-5 lg:p-5 xl:flex-col xl:items-stretch"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <h2 id="share-panel" className="font-display text-h3">
          {t("title")}
        </h2>
        <p className="text-small text-muted-foreground">{t("intro")}</p>
        <div className="flex flex-col gap-1">
          <label htmlFor="share-link" className="text-small font-semibold">
            {t("link")}
          </label>
          <input
            id="share-link"
            readOnly
            value={link}
            dir="ltr"
            className="h-11 w-full min-w-0 rounded-md bg-muted px-3 text-small"
          />
        </div>
        <a
          href={shareTargets(title, canonicalUrl).whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          data-offer-trigger
          className={cn(
            buttonVariants({ width: "full" }),
            "lg:w-auto lg:self-start xl:w-full xl:self-stretch",
          )}
        >
          <MessageCircleIcon aria-hidden />
          {t("whatsapp")}
        </a>
      </div>
      <figure className="flex flex-col items-center gap-2">
        {/* QR codes stay black on white and never mirror (scanners need it). */}
        <svg
          role="img"
          aria-label={t("qrLabel")}
          viewBox={`0 0 ${size} ${size}`}
          shapeRendering="crispEdges"
          className="size-40 rounded-sm"
        >
          <rect width={size} height={size} className="fill-white" />
          <path d={path} className="fill-black" />
        </svg>
        <figcaption className="text-center text-xs text-muted-foreground">
          {t("qrCaption")}
        </figcaption>
        <a
          href={file}
          download={`qr-${slug}.svg`}
          data-offer-trigger
          className={cn(buttonVariants({ variant: "secondary" }), "w-full")}
        >
          <DownloadIcon aria-hidden />
          {t("download")}
        </a>
      </figure>
    </section>
  );
}
