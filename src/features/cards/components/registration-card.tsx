import { CircleXIcon, LockIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Logo } from "@/components/logo";
import { CloudImage } from "@/components/media/cloud-image";
import { APP_NAME, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { qrPath } from "@/lib/qr/matrix";

import type { CardView } from "../queries";
import "./registration-card.css";

/** Titles longer than this switch to the two-line size so they stay in their zone. */
const LONG_TITLE = 18;

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}

function QrCode({ token, label }: { token: string; label: string }) {
  const { size, path } = qrPath(token);
  return (
    // The box mirrors with the card; the code inside it never does.
    <div className="rc-qr">
      <div dir="ltr" data-testid="card-qr" data-token={token}>
        <svg
          viewBox={`0 0 ${size} ${size}`}
          shapeRendering="crispEdges"
          role="img"
          aria-label={label}
        >
          <rect width={size} height={size} fill="white" />
          <path d={path} fill="black" />
        </svg>
      </div>
    </div>
  );
}

type Props = {
  card: CardView;
  /** Card shown in a list or preview: no priority image loading. */
  priority?: boolean;
};

/**
 * The registration card (HTML/CSS, never an image: Arabic names shape correctly and
 * nothing is stored). One layout from the template config; the stub shows the QR,
 * the manual-validation reference, the thank-you, or the cancelled state.
 */
export function RegistrationCard({ card, priority = false }: Props) {
  const t = useTranslations("card");
  const locale = useLocale() as Locale;
  const format = getAppFormatter({ locale, timeZone: card.event.timeZone });
  const { event, template } = card;
  const organizer = template.logoSlots.organizer ? card.organizer : null;
  const cancelled = card.state === "cancelled";
  const ended = card.state === "ended";

  return (
    <div className="rc-frame">
      <article
        className={["rc-card", cancelled ? "rc-cancelled" : "", ended ? "rc-ended-card" : ""]
          .filter(Boolean)
          .join(" ")}
        aria-label={t("label")}
        data-testid="registration-card"
        data-state={card.state}
      >
        <div className="rc-clip">
          <div className="rc-top">
            {template.logoSlots.platform ? (
              <div className="rc-brand">
                <span className="rc-brand-mark" aria-hidden>
                  <Logo size={36} label={APP_NAME} />
                </span>
                <span className="rc-wordmark">{APP_NAME}</span>
              </div>
            ) : null}
            {organizer ? (
              <div className="rc-organizer">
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
                  <span className="rc-organizer-name">{organizer.name}</span>
                </span>
              </div>
            ) : null}
            <div className="rc-kind-row">
              <span className="rc-kind">{t("label")}</span>
              <span className="rc-entry">
                <span>{event.isFree ? t("free") : (event.priceText ?? t("paid"))}</span>
              </span>
            </div>
            <div className="rc-cover">
              {event.coverPublicId ? (
                <CloudImage
                  family="cover"
                  publicId={event.coverPublicId}
                  alt=""
                  sizes="(min-width: 640px) 400px, 100vw"
                  priority={priority}
                  className="rc-cover-image"
                />
              ) : null}
            </div>
            <div className="rc-date-badge" aria-hidden>
              <span className="rc-date-day">
                {format.dateTime(event.startsAt, "eventDayNumber")}
              </span>
              <span className="rc-date-month">
                {format.dateTime(event.startsAt, "eventMonthShort").replace(".", "")}
              </span>
            </div>
            <div className="rc-title-block">
              <h2
                className={["rc-title", event.title.length > LONG_TITLE ? "rc-title-long" : ""]
                  .filter(Boolean)
                  .join(" ")}
              >
                {event.title}
              </h2>
              {event.typeName ? <span className="rc-subtitle">{event.typeName}</span> : null}
            </div>
            <dl className="rc-tiles">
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
                <dd className="rc-tile-value">
                  {event.isOnline ? t("online") : (event.venue ?? t("venueTbc"))}
                </dd>
              </div>
            </dl>
          </div>

          {card.qrToken ? (
            <QrCode token={card.qrToken} label={t("qrLabel")} />
          ) : card.state === "manual" ? (
            <div className="rc-manual">
              <span className="rc-manual-title">{t("manual.title")}</span>
              <span className="rc-manual-number" dir="ltr">
                <span>{t("referencePrefix")}</span>
                <span>{card.reference}</span>
              </span>
              <span className="rc-manual-hint">{t("manual.hint")}</span>
            </div>
          ) : ended ? (
            <div className="rc-ended">
              <span className="rc-mascot">
                <Logo size={64} variant="celebrate" label={APP_NAME} />
              </span>
              <span>{t("ended.thanks")}</span>
            </div>
          ) : (
            <div className="rc-cancelled-box">
              <CircleXIcon aria-hidden strokeWidth={1.75} />
              <span>
                {card.cancelledAt
                  ? t("cancelled.on", { date: format.dateTime(card.cancelledAt, "eventDayMonth") })
                  : t("cancelled.title")}
              </span>
            </div>
          )}

          <div className="rc-person">
            <span className="rc-person-label">{t("participant")}</span>
            <p className="rc-person-name">
              <span>{card.firstName}</span>
              <span>{card.lastName}</span>
            </p>
            <span className="rc-person-line">
              {ended
                ? t("ended.line", { date: format.dateTime(event.endsAt, "eventDayMonth") })
                : organizer
                  ? t("personLineWith", { organizer: organizer.name })
                  : t("personLine")}
            </span>
            <span className="rc-reference" dir="ltr" data-testid="card-reference">
              <span>{t("referencePrefix")}</span>
              <span>{card.reference}</span>
            </span>
          </div>
          <div className="rc-personal">
            <LockIcon aria-hidden strokeWidth={2} />
            <span>{t("personal")}</span>
          </div>
          {template.logoSlots.platform ? (
            <div className="rc-stub-mascot" aria-hidden>
              <span className="rc-mascot">
                <Logo size={48} label={APP_NAME} />
              </span>
            </div>
          ) : null}
          <div className="rc-perforation" aria-hidden />
          {cancelled ? (
            <div className="rc-band" aria-hidden>
              <span>{t("cancelled.band")}</span>
            </div>
          ) : null}
        </div>
        <span className="rc-notch-start" aria-hidden />
        <span className="rc-notch-end" aria-hidden />
      </article>
    </div>
  );
}
