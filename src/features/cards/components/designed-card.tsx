import type { CSSProperties, ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";

import { Logo } from "@/components/logo";
import { CloudImage } from "@/components/media/cloud-image";
import { APP_NAME, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

import type { CardDesign } from "../lib/template";
import type { CardView } from "../queries";
import "./designed-card.css";

export function DesignedCard({
  card,
  design,
  stub,
  priority,
}: {
  card: CardView;
  design: CardDesign;
  stub: ReactNode;
  priority: boolean;
}) {
  const t = useTranslations("card");
  const locale = useLocale() as Locale;
  const { event, organizer } = card;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const date = (value: Date) => format.dateTime(value, "cardDate");
  const starts = date(event.startsAt);
  const ends = date(event.endsAt);
  const fields = {
    name: (
      <p className="dc-name" dir="auto">
        {card.firstName} {card.lastName}
      </p>
    ),
    title: <h2 dir="auto">{event.title}</h2>,
    dates: (
      <p>
        {starts === ends ? starts : t("design.dateRange", { starts, ends })}
        {" · "}
        {format.dateTime(event.startsAt, "eventTime")}
      </p>
    ),
    venue: <p>{event.isOnline ? t("online") : (event.venue ?? t("venueTbc"))}</p>,
    reference: (
      <p dir="ltr" data-testid="card-reference">
        {t("referencePrefix")} {card.reference}
      </p>
    ),
    customLine: design.customLine ? <p dir="auto">{design.customLine}</p> : null,
  };
  const group = (position: "top" | "details" | "bottom") =>
    Object.entries(fields)
      .filter(([key]) => design.fields[key as keyof typeof fields] === position)
      .map(([key, field]) => field && <div key={key}>{field}</div>);
  const top = group("top");
  const details = group("details");
  const bottom = group("bottom");
  const style = {
    "--dc-background": `#${design.colors.background}`,
    "--dc-text": `#${design.colors.text}`,
    "--dc-name": `#${design.colors.name}`,
    "--dc-accent": `#${design.colors.accent}`,
    "--dc-logo-size": `${design.logo.size}px`,
    "--dc-qr-size": `${design.qr.size}px`,
  } as CSSProperties;

  return (
    <article
      aria-label={t("label")}
      className="dc-card"
      data-testid="registration-card"
      data-state={card.state}
      data-template={design.kind}
      data-orientation={design.orientation}
      data-qr-position={design.qr.position}
      data-qr-frame={design.qr.frame}
      style={style}
    >
      {design.artworkPublicId ? (
        <CloudImage
          family="artwork"
          publicId={design.artworkPublicId}
          alt=""
          sizes="(min-width: 640px) 420px, 100vw"
          priority={priority}
          className="dc-artwork"
        />
      ) : null}
      <div className="dc-logos" data-logo-position={design.logo.position}>
        {design.showAgencyLogo ? (
          <span className="dc-agency">
            <Logo size={32} label={APP_NAME} /> {APP_NAME}
          </span>
        ) : null}
        {organizer ? (
          <span className="dc-organizer">
            {organizer.logoPublicId ? (
              <CloudImage
                family="logo"
                publicId={organizer.logoPublicId}
                alt={organizer.name}
                sizes={`${design.logo.size}px`}
              />
            ) : (
              <bdi>{organizer.name}</bdi>
            )}
          </span>
        ) : null}
      </div>
      <div className="dc-main">
        <div className="dc-fields">
          <div className="dc-group dc-top">{top}</div>
          <div className="dc-group">{details}</div>
          <div className="dc-group">{bottom}</div>
        </div>
        <div className="dc-stub">{stub}</div>
      </div>
    </article>
  );
}
