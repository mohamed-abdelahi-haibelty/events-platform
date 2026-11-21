import { Column, Img, Row, Section, Text } from "react-email";

import { cardColor } from "../../cards/appearance";
import type { CardDesign } from "../../cards/design";
import { getDirection } from "../../i18n/direction";
import type { EmailChrome } from "./layout";
import { fontFor } from "./layout";
import { emailTheme } from "./theme";

type Props = {
  chrome: EmailChrome;
  design: CardDesign;
  artworkUrl: string | null;
  organizerLogoUrl: string | null;
  organizerName: string | null;
  qrImageUrl: string | null;
  qrAlt: string;
  name: string;
  title: string;
  dates: string;
  venue: string;
  reference: string;
};

export function DesignedEmailCard({
  chrome,
  design,
  artworkUrl,
  organizerLogoUrl,
  organizerName,
  qrImageUrl,
  qrAlt,
  name,
  title,
  dates,
  venue,
  reference,
}: Props) {
  const dir = getDirection(chrome.locale);
  // Physical alignment is required in older email clients.
  const start = dir === "rtl" ? "right" : "left";
  const end = dir === "rtl" ? "left" : "right";
  const align =
    design.logo.position === "center" ? "center" : design.logo.position === "start" ? start : end;
  const { colors, fields, qr } = design;
  const nameColor = cardColor(colors.name);
  const background = cardColor(colors.background);
  const textColor = cardColor(colors.text);
  const accent = cardColor(colors.accent);
  const display = fontFor(chrome.locale, true);
  const values = { name, title, dates, venue, reference, customLine: design.customLine };
  const details = (["top", "details", "bottom"] as const).flatMap((position) =>
    (Object.keys(values) as (keyof typeof values)[])
      .filter((field) => fields[field] === position && values[field])
      .map((field) => (
        <Text
          key={field}
          dir={field === "reference" ? "ltr" : "auto"}
          style={{
            margin: "0 0 8px",
            wordBreak: "break-word",
            fontFamily: display,
            textAlign: start,
            fontSize: field === "name" ? "20px" : "14px",
            fontWeight: field === "name" || field === "title" ? 800 : 500,
            color: field === "name" ? nameColor : textColor,
          }}
        >
          {values[field]}
        </Text>
      )),
  );
  const qrImage = qrImageUrl ? (
    <Img
      src={qrImageUrl}
      width={qr.size}
      height={qr.size}
      alt={qrAlt}
      style={{
        display: "block",
        margin: "0 auto",
        backgroundColor: "white",
        ...(qr.frame === "accent" ? { border: `2px solid ${accent}` } : {}),
      }}
    />
  ) : fields.reference === "hidden" ? (
    <Text dir="ltr" style={{ margin: "0", fontWeight: 700, color: textColor, textAlign: start }}>
      {reference}
    </Text>
  ) : null;
  const columns = design.orientation === "landscape" && qr.position !== "bottom" && qrImageUrl;
  const qrColumn = <Column style={{ width: qr.size + 8, verticalAlign: "top" }}>{qrImage}</Column>;
  return (
    <Section
      dir={dir}
      data-card-design={design.kind}
      style={{
        maxWidth: design.orientation === "portrait" ? "340px" : "440px",
        margin: "20px auto 0",
        padding: "12px",
        borderTop: `6px solid ${accent}`,
        backgroundColor: background,
        borderRadius: "12px",
      }}
    >
      {artworkUrl ? (
        <Img
          src={artworkUrl}
          width="100%"
          alt=""
          style={{ borderRadius: "6px", marginBottom: "8px" }}
        />
      ) : null}
      <Row dir={dir} style={{ marginBottom: "12px" }}>
        {design.showAgencyLogo ? (
          <Column style={{ width: "36px", verticalAlign: "middle" }}>
            <Img src={chrome.logoUrl} alt={chrome.appName} width="26" height="30" />
          </Column>
        ) : null}
        {organizerName ? (
          <Column align={align} style={{ textAlign: align, verticalAlign: "middle" }}>
            {organizerLogoUrl ? (
              <Img
                src={organizerLogoUrl}
                width={design.logo.size}
                height={design.logo.size}
                alt={organizerName}
                style={{ backgroundColor: emailTheme.organizerLogoSurface, objectFit: "contain" }}
              />
            ) : (
              <Text style={{ margin: 0, color: textColor, fontWeight: 700 }}>{organizerName}</Text>
            )}
          </Column>
        ) : null}
      </Row>
      {columns ? (
        <Row dir={dir}>
          {qr.position === "start" ? qrColumn : null}
          <Column style={{ verticalAlign: "top", padding: "0 6px" }}>{details}</Column>
          {qr.position === "end" ? qrColumn : null}
        </Row>
      ) : (
        <>
          {qr.position === "start" ? qrImage : null}
          {details}
          {qr.position !== "start" ? qrImage : null}
        </>
      )}
    </Section>
  );
}
