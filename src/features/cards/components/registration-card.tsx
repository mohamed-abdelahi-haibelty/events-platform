import { CircleXIcon, LockIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type * as React from "react";

import { Logo } from "@/components/logo";
import { CloudImage } from "@/components/media/cloud-image";
import { CARD_OVERLAYS, CARD_ZONES, titleFontSize, zoneStyle } from "@/lib/cards/geometry";
import { APP_NAME, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { qrPath } from "@/lib/qr/matrix";

import type { CardView } from "../queries";
import { ArtworkPlateCard } from "./artwork-plate-card";
import { DesignedCard, type CardPreview } from "./designed-card";
import { AnimatedCardStamp } from "./animated-card-stamp";
import { CheckInStamp } from "@/components/check-in-stamp";
import { contentProps } from "@/lib/i18n/content-language";
import "./registration-card.css";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}

/** The signed QR, quiet zone included, filling its 42 mm box. */
export function QrSvg({ token, label }: { token: string; label?: string }) {
  const { size, path } = qrPath(token);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <rect width={size} height={size} fill="white" />
      <path d={path} fill="black" />
    </svg>
  );
}

type Props = {
  card: CardView;
  /** The card is the page's main image: load its cover first. */
  priority?: boolean;
  /** An admin preview: the sample title is no heading of the page. */
  preview?: CardPreview;
};

/**
 * The registration card (HTML/CSS, never an image: Arabic names shape correctly and
 * nothing is stored), drawn in millimetres from `src/lib/cards/geometry.ts`. One layout;
 * only the stub box changes with the state: QR, manual reference, thanks, or cancelled.
 */
export function RegistrationCard({ card, priority = false, preview }: Props) {
  const t = useTranslations("card");
  const locale = useLocale() as Locale;
  const format = getAppFormatter({ locale, timeZone: card.event.timeZone });
  const { event, template, state } = card;
  const reference = (
    <>
      <span>{t("referencePrefix")}</span>
      <span>{card.reference}</span>
    </>
  );

  if ("version" in template && template.version === 2) {
    return (
      <ArtworkPlateCard
        card={card}
        design={template}
        stub={<StubBox card={card} reference={reference} format={format} designed />}
        priority={priority}
      />
    );
  }

  if ("version" in template) {
    return (
      <DesignedCard
        card={card}
        design={template}
        stub={<StubBox card={card} reference={reference} format={format} designed />}
        priority={priority}
        preview={preview}
      />
    );
  }

  const organizer = template.logoSlots.organizer ? card.organizer : null;

  return (
    <div className="rc-frame">
      <article
        className="rc-card"
        aria-label={t("label")}
        data-testid="registration-card"
        data-state={state}
      >
        <div className="rc-clip">
          <div className="rc-top">
            {template.logoSlots.platform ? (
              <div className="rc-zone rc-brand" style={zoneStyle(CARD_ZONES.brand)}>
                <span className="rc-brand-mark" aria-hidden>
                  <Logo size={36} label={APP_NAME} />
                </span>
                <span className="rc-wordmark">{APP_NAME}</span>
              </div>
            ) : null}
            {organizer ? (
              <div className="rc-zone rc-organizer" style={zoneStyle(CARD_ZONES.organizer)}>
                <span className="rc-organizer-pill">
                  <span className="rc-organizer-logo" aria-hidden>
                    {organizer.logoPublicId ? (
                      <CloudImage
                        family="logo"
                        publicId={organizer.logoPublicId}
                        alt=""
                        sizes="96px"
                        className="rc-organizer-logo-image"
                      />
                    ) : (
                      <span>{initials(organizer.name)}</span>
                    )}
                  </span>
                  <bdi className="rc-organizer-name">{organizer.name}</bdi>
                </span>
              </div>
            ) : null}
            <div className="rc-zone rc-kind-row" style={zoneStyle(CARD_ZONES.kind)}>
              <span className="rc-kind">{t("label")}</span>
              <span className="rc-entry">
                <span>{event.isFree ? t("free") : (event.priceText ?? t("paid"))}</span>
              </span>
            </div>
            <div className="rc-zone rc-cover" style={zoneStyle(CARD_ZONES.cover)}>
              {event.coverPublicId ? (
                <CloudImage
                  family="cover"
                  publicId={event.coverPublicId}
                  alt=""
                  sizes="(min-width: 640px) 420px, 100vw"
                  priority={priority}
                  className="rc-cover-image"
                />
              ) : null}
            </div>
            <div
              className="rc-zone rc-date-badge"
              style={zoneStyle(CARD_OVERLAYS.dateBadge)}
              aria-hidden
            >
              <span className="rc-date-day">
                {format.dateTime(event.startsAt, "eventDayNumber")}
              </span>
              <span className="rc-date-month">
                {format.dateTime(event.startsAt, "eventMonthShort").replace(".", "")}
              </span>
            </div>
            <div className="rc-zone rc-title-block" style={zoneStyle(CARD_ZONES.title)}>
              {preview ? (
                <p
                  {...contentProps(event.titleLocale, "rc-title")}
                  style={{ fontSize: `${titleFontSize(event.title)}em` }}
                >
                  {event.title}
                </p>
              ) : (
                <h2
                  {...contentProps(event.titleLocale, "rc-title")}
                  style={{ fontSize: `${titleFontSize(event.title)}em` }}
                >
                  {event.title}
                </h2>
              )}
              {event.typeName ? <span className="rc-subtitle">{event.typeName}</span> : null}
            </div>
            <dl className="rc-zone rc-tiles" style={zoneStyle(CARD_ZONES.tiles)}>
              <div className="rc-tile">
                <dt className="rc-tile-label">{t("date")}</dt>
                <dd className="rc-tile-value">{format.dateTime(event.startsAt, "cardDate")}</dd>
              </div>
              <div className="rc-tile">
                <dt className="rc-tile-label">{t("time")}</dt>
                <dd className="rc-tile-value" dir="ltr">
                  {format.dateTime(event.startsAt, "eventTime")}
                </dd>
              </div>
              <div className="rc-tile">
                <dt className="rc-tile-label">{t("venue")}</dt>
                <dd className="rc-tile-value rc-tile-value-auto">
                  {event.isOnline ? t("online") : (event.venue ?? t("venueTbc"))}
                </dd>
              </div>
            </dl>
          </div>

          <StubBox card={card} reference={reference} format={format} />

          <div className="rc-zone rc-person" style={zoneStyle(CARD_ZONES.person)}>
            <span className="rc-person-label">{t("participant")}</span>
            <p className="rc-person-name">
              <span>{card.firstName}</span>
              <span>{card.lastName}</span>
            </p>
            <span className="rc-person-line">
              {state === "past"
                ? t("past.line", { date: format.dateTime(event.endsAt, "eventDayMonth") })
                : organizer
                  ? t.rich("personLineWithName", {
                      organizer: organizer.name,
                      name: (chunks) => <bdi className="rc-person-organizer">{chunks}</bdi>,
                    })
                  : t("personLine")}
            </span>
            <span className="rc-reference" dir="ltr" data-testid="card-reference">
              {reference}
            </span>
          </div>
          <div className="rc-zone rc-personal" style={zoneStyle(CARD_ZONES.personal)}>
            <LockIcon aria-hidden strokeWidth={2} />
            <span>{t("personal")}</span>
          </div>
          {template.logoSlots.platform ? (
            <div
              className="rc-zone rc-stub-mascot"
              style={zoneStyle(CARD_ZONES.mascot)}
              aria-hidden
            >
              <span className="rc-mascot rc-bob">
                <Logo size={48} label={APP_NAME} />
              </span>
            </div>
          ) : null}
          <div className="rc-perforation" aria-hidden />
          {state === "cancelled" || state === "event_cancelled" ? (
            <div className="rc-band" aria-hidden>
              <span>{state === "cancelled" ? t("cancelled.band") : t("eventCancelled.band")}</span>
            </div>
          ) : null}
        </div>
        <span className="rc-notch rc-notch-start" aria-hidden />
        <span className="rc-notch rc-notch-end" aria-hidden />
      </article>
    </div>
  );
}

export function StubBox({
  card,
  reference,
  format,
  designed = false,
}: {
  card: CardView;
  reference: React.ReactNode;
  format: ReturnType<typeof getAppFormatter>;
  designed?: boolean;
}) {
  const t = useTranslations("card");
  const style = designed ? undefined : zoneStyle(CARD_ZONES.stub);
  switch (card.state) {
    case "checked_in":
    case "valid":
      return (
        // The box mirrors with the card; the code inside it never does.
        <div className="rc-zone rc-qr" style={style}>
          {card.qrToken ? (
            <div className="rc-qr-code" dir="ltr" data-testid="card-qr" data-token={card.qrToken}>
              <QrSvg token={card.qrToken} label={t("qrLabel")} />
            </div>
          ) : null}
          {card.checkedInAt ? (
            <AnimatedCardStamp stampKey={`${card.reference}:${card.checkedInAt.toISOString()}`}>
              <CheckInStamp at={card.checkedInAt} timeZone={card.event.timeZone} ticket />
            </AnimatedCardStamp>
          ) : null}
        </div>
      );
    case "no_qr":
      return (
        <div className="rc-zone rc-manual" style={style}>
          <span className="rc-manual-title">{t("manual.title")}</span>
          <span className="rc-manual-number" dir="ltr">
            {reference}
          </span>
          <span className="rc-manual-hint">{t("manual.hint")}</span>
        </div>
      );
    case "past":
      return (
        <div className="rc-zone rc-past" style={style}>
          {!designed || ("version" in card.template && card.template.showAgencyLogo) ? (
            <span className="rc-mascot">
              <Logo size={64} variant="celebrate" label={APP_NAME} />
            </span>
          ) : null}
          <span>{t("past.thanks")}</span>
        </div>
      );
    case "cancelled":
      return (
        <div className="rc-zone rc-cancelled-box" style={style}>
          <CircleXIcon aria-hidden strokeWidth={1.75} />
          <span>
            {card.cancelledAt
              ? t("cancelled.on", { date: format.dateTime(card.cancelledAt, "eventDayMonth") })
              : t("cancelled.title")}
          </span>
        </div>
      );
    case "event_cancelled":
      return (
        <div className="rc-zone rc-cancelled-box" style={style}>
          <CircleXIcon aria-hidden strokeWidth={1.75} />
          <span>{t("eventCancelled.title")}</span>
        </div>
      );
    default: {
      const unreachable: never = card.state;
      return unreachable;
    }
  }
}
