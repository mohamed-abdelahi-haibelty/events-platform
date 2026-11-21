import { Column, Img, Link, Row, Section, Text } from "react-email";

import type { ArtworkPlateDesign } from "../../cards/design";
import { cardColor } from "../../cards/appearance";
import { getDirection } from "../../i18n/direction";
import type { EmailChrome } from "./layout";
import { fontFor } from "./layout";
import { emailTheme } from "./theme";

type Props = {
  chrome: EmailChrome;
  design: ArtworkPlateDesign;
  artworkUrl: string;
  cardUrl: string;
  qrImageUrl: string | null;
  qrAlt: string;
  name: string;
  dateTime: string;
  reference: string;
};

const PLATE_COLORS = {
  white: { background: emailTheme.tile, text: emailTheme.ink },
  ink: { background: emailTheme.ink, text: emailTheme.tile },
  accent: { background: emailTheme.tile, text: emailTheme.ink },
} as const;

/**
 * The artwork card in an email: the artwork as a linked image (no text on it, so image
 * blocking only hides decoration), then the info plate as a table that every client
 * renders. The QR is always on white.
 */
export function ArtworkPlateEmailCard({
  chrome,
  design,
  artworkUrl,
  cardUrl,
  qrImageUrl,
  qrAlt,
  name,
  dateTime,
  reference,
}: Props) {
  const dir = getDirection(chrome.locale);
  const start = dir === "rtl" ? "right" : "left";
  const colors = PLATE_COLORS[design.plate.style];
  const background = design.plate.accent ? cardColor(design.plate.accent) : colors.background;
  const display = fontFor(chrome.locale, true);
  const qrPx = Math.round(design.qrSizeMm * 3.24);
  const text = (value: string, size: number, weight: number, ltr = false) => (
    <Text
      dir={ltr ? "ltr" : "auto"}
      style={{
        margin: "0 0 6px",
        fontFamily: display,
        fontSize: `${size}px`,
        fontWeight: weight,
        color: colors.text,
        textAlign: start,
        wordBreak: "break-word",
      }}
    >
      {value}
    </Text>
  );
  return (
    <Section
      data-card-design="artwork_plate"
      style={{
        maxWidth: design.orientation === "portrait" ? "340px" : "440px",
        margin: "20px auto 0",
      }}
    >
      <Link href={cardUrl}>
        <Img
          src={artworkUrl}
          width="100%"
          alt=""
          style={{ display: "block", borderRadius: "10px", backgroundColor: emailTheme.tile }}
        />
      </Link>
      <Section
        dir={dir}
        style={{
          marginTop: "8px",
          padding: "12px",
          borderRadius: "10px",
          backgroundColor: background,
        }}
      >
        <Row dir={dir}>
          {qrImageUrl ? (
            <Column style={{ width: `${qrPx + 12}px`, verticalAlign: "top" }}>
              <Img
                src={qrImageUrl}
                width={qrPx}
                height={qrPx}
                alt={qrAlt}
                style={{ display: "block", backgroundColor: emailTheme.tile }}
              />
            </Column>
          ) : null}
          <Column style={{ verticalAlign: "middle", padding: "0 6px" }}>
            {text(name, 18, 800)}
            {design.fields.dateTime ? text(dateTime, 13, 600) : null}
            {design.fields.freeLine ? text(design.fields.freeLine, 13, 600) : null}
            {text(reference, 13, 700, true)}
          </Column>
        </Row>
      </Section>
    </Section>
  );
}
