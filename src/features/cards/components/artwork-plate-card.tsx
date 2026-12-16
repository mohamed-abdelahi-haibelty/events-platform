import type { CSSProperties, ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";

import { CloudImage } from "@/components/media/cloud-image";
import { plateRect } from "@/lib/cards/artwork";
import type { ArtworkPlateDesign } from "@/lib/cards/design";
import { deliveryUrl } from "@/lib/cloudinary/url";
import type { Locale } from "@/lib/config";
import { getDirection } from "@/lib/i18n/direction";
import { getAppFormatter } from "@/lib/i18n/format";

import type { CardView } from "../queries";
import "./artwork-plate-card.css";

/**
 * The organizer's artwork card: the full A6 artwork (bleed hidden) with the fixed info
 * plate on top. 1 em = 1 mm. The plate never moves; in Arabic only its content runs
 * right to left, so the QR sits on the other side inside the plate.
 */
export function ArtworkPlateCard({
  card,
  design,
  stub,
  priority,
}: {
  card: CardView;
  design: ArtworkPlateDesign;
  stub: ReactNode;
  priority: boolean;
}) {
  const t = useTranslations("card");
  const locale = useLocale() as Locale;
  const { event } = card;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const plate = plateRect(design.orientation);
  const style = {
    "--ap-qr": `${design.qrSizeMm}em`,
    "--ap-accent": design.plate.accent ? `#${design.plate.accent}` : undefined,
    "--ap-print": `url("${deliveryUrl("card_art_print", design.artworkPublicId)}")`,
  } as CSSProperties;
  return (
    <div className="ap-frame" data-orientation={design.orientation}>
      <article
        aria-label={t("label")}
        className="ap-card"
        dir="ltr"
        data-testid="registration-card"
        data-state={card.state}
        data-template="custom"
        data-layout="artwork_plate"
        data-orientation={design.orientation}
        data-plate-style={design.plate.style}
        style={style}
      >
        <div className="ap-clip">
          <div className="ap-artwork" data-testid="card-artwork">
            <CloudImage
              family="plate"
              publicId={design.artworkPublicId}
              alt=""
              sizes="(min-width: 640px) 420px, 100vw"
              priority={priority}
              className="ap-artwork-image"
            />
          </div>
          <section
            className="ap-plate"
            dir={getDirection(locale)}
            data-testid="card-plate"
            style={{
              left: `${plate.x}em`,
              top: `${plate.y}em`,
              width: `${plate.w}em`,
              height: `${plate.h}em`,
            }}
          >
            <div className="ap-stub">{stub}</div>
            <div className="ap-info">
              <span className="ap-label">{t("participant")}</span>
              <p className="ap-name" dir="auto">
                <span>{card.firstName}</span> <span>{card.lastName}</span>
              </p>
              {design.fields.dateTime ? (
                <p className="ap-line">
                  {format.dateTime(event.startsAt, "cardDate")}
                  {" · "}
                  <span dir="ltr">{format.dateTime(event.startsAt, "eventTime")}</span>
                </p>
              ) : null}
              {design.fields.freeLine ? (
                <p className="ap-line" dir="auto">
                  {design.fields.freeLine}
                </p>
              ) : null}
              <p className="ap-reference">
                <span>{t("referencePrefix")}</span>{" "}
                <bdi className="ap-code" dir="ltr" data-testid="card-reference">
                  {card.reference}
                </bdi>
              </p>
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}
