import { CircleXIcon, LockIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Logo } from "@/components/logo";
import { CloudImage } from "@/components/media/cloud-image";
import { APP_NAME, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { qrPath } from "@/lib/qr/matrix";

import type { CardView } from "../queries";
import styles from "./registration-card.module.css";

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
    <div className={styles.qr} dir="ltr" data-testid="card-qr" data-token={token}>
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
    <div className={styles.frame}>
      <article
        className={[styles.card, cancelled ? styles.cancelled : "", ended ? styles.endedCard : ""]
          .filter(Boolean)
          .join(" ")}
        aria-label={t("label")}
        data-testid="registration-card"
        data-state={card.state}
      >
        <div className={styles.clip}>
          <div className={styles.top}>
            {template.logoSlots.platform ? (
              <div className={styles.brand}>
                <span className={styles.brandMark}>
                  <Logo size={36} label={APP_NAME} withWordmark />
                </span>
                <span className={styles.wordmark}>{APP_NAME}</span>
              </div>
            ) : null}
            {organizer ? (
              <div className={styles.organizer}>
                <span className={styles.organizerPill}>
                  <span className={styles.organizerLogo} aria-hidden>
                    {organizer.logoPublicId ? (
                      <CloudImage
                        family="logo"
                        publicId={organizer.logoPublicId}
                        alt=""
                        sizes="96px"
                        className={styles.organizerLogoImage ?? ""}
                      />
                    ) : (
                      <span>{initials(organizer.name)}</span>
                    )}
                  </span>
                  <span className={styles.organizerName}>{organizer.name}</span>
                </span>
              </div>
            ) : null}
            <div className={styles.kindRow}>
              <span className={styles.kind}>{t("label")}</span>
              <span className={styles.entry}>
                <span>{event.isFree ? t("free") : (event.priceText ?? t("paid"))}</span>
              </span>
            </div>
            <div className={styles.cover}>
              {event.coverPublicId ? (
                <CloudImage
                  family="cover"
                  publicId={event.coverPublicId}
                  alt=""
                  sizes="(min-width: 640px) 400px, 100vw"
                  priority={priority}
                  className={styles.coverImage ?? ""}
                />
              ) : null}
            </div>
            <div className={styles.dateBadge} aria-hidden>
              <span className={styles.dateDay}>
                {format.dateTime(event.startsAt, "eventDayNumber")}
              </span>
              <span className={styles.dateMonth}>
                {format.dateTime(event.startsAt, "eventMonthShort").replace(".", "")}
              </span>
            </div>
            <div className={styles.titleBlock}>
              <h2
                className={[styles.title, event.title.length > LONG_TITLE ? styles.titleLong : ""]
                  .filter(Boolean)
                  .join(" ")}
              >
                {event.title}
              </h2>
              {event.typeName ? <span className={styles.subtitle}>{event.typeName}</span> : null}
            </div>
            <dl className={styles.tiles}>
              <div className={styles.tile}>
                <dt className={styles.tileLabel}>{t("date")}</dt>
                <dd className={styles.tileValue}>{format.dateTime(event.startsAt, "cardDate")}</dd>
              </div>
              <div className={styles.tile}>
                <dt className={styles.tileLabel}>{t("time")}</dt>
                <dd className={styles.tileValue} dir="ltr">
                  {format.dateTime(event.startsAt, "eventTime")}
                </dd>
              </div>
              <div className={styles.tile}>
                <dt className={styles.tileLabel}>{t("venue")}</dt>
                <dd className={styles.tileValue}>
                  {event.isOnline ? t("online") : (event.venue ?? t("venueTbc"))}
                </dd>
              </div>
            </dl>
          </div>

          {card.qrToken ? (
            <QrCode token={card.qrToken} label={t("qrLabel")} />
          ) : card.state === "manual" ? (
            <div className={styles.manual}>
              <span className={styles.manualTitle}>{t("manual.title")}</span>
              <span className={styles.manualNumber} dir="ltr">
                <span>{t("referencePrefix")}</span>
                <span>{card.reference}</span>
              </span>
              <span className={styles.manualHint}>{t("manual.hint")}</span>
            </div>
          ) : ended ? (
            <div className={styles.ended}>
              <span className={styles.mascot}>
                <Logo size={64} variant="celebrate" label={APP_NAME} />
              </span>
              <span>{t("ended.thanks")}</span>
            </div>
          ) : (
            <div className={styles.cancelledBox}>
              <CircleXIcon aria-hidden strokeWidth={1.75} />
              <span>
                {card.cancelledAt
                  ? t("cancelled.on", { date: format.dateTime(card.cancelledAt, "eventDayMonth") })
                  : t("cancelled.title")}
              </span>
            </div>
          )}

          <div className={styles.person}>
            <span className={styles.personLabel}>{t("participant")}</span>
            <p className={styles.personName}>
              <span>{card.firstName}</span>
              <span>{card.lastName}</span>
            </p>
            <span className={styles.personLine}>
              {ended
                ? t("ended.line", { date: format.dateTime(event.endsAt, "eventDayMonth") })
                : organizer
                  ? t("personLineWith", { organizer: organizer.name })
                  : t("personLine")}
            </span>
            <span className={styles.reference} dir="ltr" data-testid="card-reference">
              <span>{t("referencePrefix")}</span>
              <span>{card.reference}</span>
            </span>
          </div>
          <div className={styles.personal}>
            <LockIcon aria-hidden strokeWidth={2} />
            <span>{t("personal")}</span>
          </div>
          {template.logoSlots.platform ? (
            <div className={styles.stubMascot} aria-hidden>
              <span className={styles.mascot}>
                <Logo size={48} label={APP_NAME} />
              </span>
            </div>
          ) : null}
          <div className={styles.perforation} aria-hidden />
          {cancelled ? (
            <div className={styles.band} aria-hidden>
              <span>{t("cancelled.band")}</span>
            </div>
          ) : null}
        </div>
        <span className={styles.notchStart} aria-hidden />
        <span className={styles.notchEnd} aria-hidden />
      </article>
    </div>
  );
}
