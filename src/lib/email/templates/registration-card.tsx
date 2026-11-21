import { createTranslator } from "next-intl";
import { Column, Img, Link, Row, Section, Text } from "react-email";
import { z } from "zod";

import { artworkPlateSchema, cardDesignSchema } from "../../cards/design";
import { deliveryUrl } from "../../cloudinary/url";
import { EVENT_AUTHORING } from "../../config";
import { getDirection } from "../../i18n/direction";
import { getAppFormatter } from "../../i18n/format";
import { formats } from "../../i18n/formats";
import { ArtworkPlateEmailCard } from "./artwork-plate-email-card";
import { DesignedEmailCard } from "./designed-email-card";
import { defineTemplate } from "./define";
import { type EmailChrome, EmailLayout, fontFor } from "./layout";
import { CardReminderContent, EmailAction } from "./patterns";
import { emailTheme } from "./theme";

const httpUrl = z.url({ protocol: /^https?$/ });
const name = z.string().trim().min(1).max(100);

/** Everything the card shows, written at registration time (no query when sending). */
const cardPayloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  firstName: name,
  lastName: name,
  reference: z.string().regex(/^[0-9A-F]{4}-[0-9A-F]{4}$/),
  organizerName: z.string().trim().min(1).max(200).nullable(),
  organizerLogoUrl: httpUrl.nullable().default(null),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }).optional(),
  design: z.union([cardDesignSchema, artworkPlateSchema]).optional(),
  timeZone: z.string().min(1).max(64),
  venue: z.string().trim().min(1).max(400).nullable(),
  isOnline: z.boolean(),
  isFree: z.boolean(),
  priceText: z.string().trim().min(1).max(200).nullable(),
  /** The card page (its link is the access to the card). */
  cardUrl: httpUrl,
  /** The QR image route; null when the event has no QR option at registration time. */
  qrImageUrl: httpUrl.nullable(),
  calendarUrl: httpUrl,
  /** Added later: cards queued before have no cover or subtitle. */
  coverUrl: httpUrl.nullable().default(null),
  typeName: z.string().trim().min(1).max(200).nullable().default(null),
  /** The signed-in cancel page; cards queued before it existed link to the card instead. */
  cancelUrl: httpUrl.nullable().default(null),
});

/** Queued before cards existed: the title and the event page only. */
const confirmationPayloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  eventUrl: httpUrl,
});

export const registrationCardPayloadSchema = z.union([
  cardPayloadSchema,
  confirmationPayloadSchema,
]);
type CardPayload = z.infer<typeof cardPayloadSchema>;

type CardText = {
  label: string;
  entry: string;
  day: string;
  month: string;
  date: [string, string];
  time: [string, string];
  venue: [string, string];
  participant: string;
  personLine: string;
  referencePrefix: string;
  personal: string;
  manualTitle: string;
  manualHint: string;
  qrAlt: string;
};

/** The card's width in the email; 1 mm of the A6 card is about 3.24 px. */
const CARD_WIDTH = 340;
const INNER = CARD_WIDTH - 36;

const caps = { textTransform: "uppercase", fontWeight: 800 } as const;

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}

/**
 * The card as email-safe tables (`email-02-carte`): a lime top with the event (cover,
 * date badge, title, three tiles), a dashed perforation and a white stub with the QR
 * (or the manual reference) and the person. Columns follow `dir`, so Arabic mirrors.
 */
function CardBlock({
  chrome,
  payload,
  text,
}: {
  chrome: EmailChrome;
  payload: CardPayload;
  text: CardText;
}) {
  const dir = getDirection(chrome.locale);
  const align = dir === "rtl" ? "right" : "left";
  const end = dir === "rtl" ? "left" : "right";
  const display = fontFor(chrome.locale, true);
  const padStart = (value: string) =>
    dir === "rtl" ? { paddingRight: value } : { paddingLeft: value };
  const tile = (width: string, [label, value]: [string, string], ltr = false) => (
    <Column
      style={{
        width,
        backgroundColor: emailTheme.tile,
        borderRadius: "8px",
        padding: "7px 8px",
        verticalAlign: "top",
      }}
    >
      <Text style={{ ...caps, margin: 0, fontSize: "8px", color: emailTheme.muted }}>{label}</Text>
      <Text
        style={{
          margin: "2px 0 0",
          fontSize: "11px",
          fontWeight: 700,
          color: emailTheme.ink,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
        {...(ltr ? { dir: "ltr" } : {})}
      >
        {value}
      </Text>
    </Column>
  );
  const gap = <Column style={{ width: "5px" }} />;
  return (
    <Section
      dir={dir}
      style={{
        marginTop: "20px",
        borderRadius: emailTheme.blockRadius,
        backgroundColor: emailTheme.surface,
        padding: "24px 12px",
      }}
    >
      <Section
        dir={dir}
        width={CARD_WIDTH}
        style={{
          width: `${CARD_WIDTH}px`,
          maxWidth: "100%",
          margin: "0 auto",
          borderRadius: "16px",
          overflow: "hidden",
          backgroundColor: emailTheme.tile,
          textAlign: align,
        }}
      >
        <Section
          dir={dir}
          data-card="top"
          style={{ backgroundColor: emailTheme.accent, padding: "18px 18px 16px" }}
        >
          <Row dir={dir}>
            <Column style={{ verticalAlign: "middle" }}>
              <Img
                src={chrome.logoUrl}
                width="26"
                height="30"
                alt=""
                style={{ display: "inline-block", verticalAlign: "middle" }}
              />
              <span
                style={{
                  ...padStart("6px"),
                  fontFamily: display,
                  fontSize: "13px",
                  fontWeight: 800,
                  color: emailTheme.ink,
                  verticalAlign: "middle",
                }}
              >
                {chrome.appName}
              </span>
            </Column>
            {payload.organizerName ? (
              <Column style={{ verticalAlign: "middle", textAlign: end }}>
                <span
                  style={{
                    display: "inline-block",
                    backgroundColor: emailTheme.tile,
                    borderRadius: "9999px",
                    padding: "4px 10px 4px 4px",
                    whiteSpace: "nowrap",
                  }}
                >
                  {payload.organizerLogoUrl ? (
                    <Img
                      src={payload.organizerLogoUrl}
                      width="22"
                      height="22"
                      alt=""
                      style={{
                        display: "inline-block",
                        verticalAlign: "middle",
                        borderRadius: "11px",
                        backgroundColor: emailTheme.organizerLogoSurface,
                      }}
                    />
                  ) : (
                    <span
                      style={{
                        display: "inline-block",
                        width: "22px",
                        height: "22px",
                        lineHeight: "22px",
                        borderRadius: "11px",
                        textAlign: "center",
                        backgroundColor: emailTheme.ink,
                        color: emailTheme.accent,
                        fontSize: "9px",
                        fontWeight: 800,
                        verticalAlign: "middle",
                      }}
                    >
                      {initials(payload.organizerName)}
                    </span>
                  )}
                  <span
                    style={{
                      ...padStart("6px"),
                      fontSize: "10px",
                      fontWeight: 700,
                      color: emailTheme.ink,
                      verticalAlign: "middle",
                    }}
                  >
                    {payload.organizerName}
                  </span>
                </span>
              </Column>
            ) : null}
          </Row>
          <Row dir={dir} style={{ marginTop: "12px" }}>
            <Column style={{ verticalAlign: "middle" }}>
              <Text
                style={{
                  ...caps,
                  margin: 0,
                  fontSize: "8px",
                  letterSpacing: "0.14em",
                  color: emailTheme.ink,
                }}
              >
                {text.label}
              </Text>
            </Column>
            <Column style={{ verticalAlign: "middle", textAlign: end }}>
              <span
                style={{
                  display: "inline-block",
                  backgroundColor: emailTheme.ink,
                  color: emailTheme.tile,
                  borderRadius: "9999px",
                  padding: "3px 8px",
                  fontSize: "8px",
                  fontWeight: 700,
                }}
              >
                {text.entry}
              </span>
            </Column>
          </Row>
          {payload.coverUrl ? (
            <Img
              src={payload.coverUrl}
              width={INNER}
              alt=""
              style={{
                display: "block",
                width: "100%",
                maxWidth: `${INNER}px`,
                height: "auto",
                marginTop: "10px",
                borderRadius: "12px",
              }}
            />
          ) : (
            <Section
              style={{
                marginTop: "10px",
                height: "96px",
                borderRadius: "12px",
                backgroundColor: emailTheme.ink,
              }}
            >
              <Text style={{ margin: 0, fontSize: "1px", lineHeight: "1px" }}>&nbsp;</Text>
            </Section>
          )}
          <Row dir={dir} style={{ marginTop: "10px" }}>
            <Column style={{ width: "52px", verticalAlign: "top" }}>
              <Section
                data-card="badge"
                style={{
                  width: "50px",
                  borderRadius: "10px",
                  backgroundColor: emailTheme.ink,
                  textAlign: "center",
                  padding: "7px 0",
                }}
              >
                <Text
                  style={{
                    margin: 0,
                    fontFamily: display,
                    fontSize: "22px",
                    lineHeight: "22px",
                    fontWeight: 800,
                    color: emailTheme.accent,
                  }}
                >
                  {text.day}
                </Text>
                <Text
                  style={{
                    ...caps,
                    margin: "2px 0 0",
                    fontSize: "8px",
                    letterSpacing: "0.12em",
                    color: emailTheme.tile,
                  }}
                >
                  {text.month}
                </Text>
              </Section>
            </Column>
            <Column style={{ verticalAlign: "middle", ...padStart("10px") }}>
              <Text
                style={{
                  margin: 0,
                  fontFamily: display,
                  fontWeight: 800,
                  fontSize: "24px",
                  lineHeight: 1.1,
                  letterSpacing: "-0.02em",
                  color: emailTheme.ink,
                }}
              >
                {payload.eventTitle}
              </Text>
              {payload.typeName ? (
                <Text
                  style={{
                    margin: "2px 0 0",
                    fontSize: "10px",
                    fontWeight: 600,
                    color: emailTheme.ink,
                  }}
                >
                  {payload.typeName}
                </Text>
              ) : null}
            </Column>
          </Row>
          <Row dir={dir} style={{ marginTop: "10px" }}>
            {tile("30%", text.date)}
            {gap}
            {tile("22%", text.time, true)}
            {gap}
            {tile("38%", text.venue)}
          </Row>
        </Section>
        <Section
          dir={dir}
          data-card="stub"
          style={{ borderTop: `2px dashed ${emailTheme.muted}`, padding: "14px 14px 16px" }}
        >
          <Row dir={dir}>
            <Column style={{ width: "140px", verticalAlign: "top" }}>
              {payload.qrImageUrl ? (
                <Img
                  src={payload.qrImageUrl}
                  width="136"
                  height="136"
                  alt={text.qrAlt}
                  style={{
                    display: "block",
                    border: `1px solid ${emailTheme.line}`,
                    borderRadius: "10px",
                  }}
                />
              ) : (
                <Section
                  style={{
                    width: "136px",
                    backgroundColor: emailTheme.sky,
                    borderRadius: "10px",
                    padding: "12px",
                  }}
                >
                  <Text style={{ margin: 0, fontSize: "10px", fontWeight: 800 }}>
                    {text.manualTitle}
                  </Text>
                  <Text style={{ margin: "10px 0 0", fontSize: "10px", fontWeight: 700 }}>
                    {text.referencePrefix}
                  </Text>
                  <Text
                    dir="ltr"
                    style={{
                      margin: "0 0 10px",
                      fontFamily: display,
                      fontSize: "17px",
                      fontWeight: 800,
                      whiteSpace: "nowrap",
                      textAlign: align,
                      color: emailTheme.ink,
                    }}
                  >
                    {payload.reference}
                  </Text>
                  <Text style={{ margin: 0, fontSize: "9px", lineHeight: 1.35 }}>
                    {text.manualHint}
                  </Text>
                </Section>
              )}
            </Column>
            <Column style={{ verticalAlign: "top", ...padStart("12px") }}>
              <Text
                style={{
                  ...caps,
                  margin: 0,
                  fontSize: "8px",
                  letterSpacing: "0.12em",
                  color: emailTheme.muted,
                }}
              >
                {text.participant}
              </Text>
              <Text
                style={{
                  margin: "6px 0 4px",
                  fontFamily: display,
                  fontWeight: 800,
                  fontSize: "20px",
                  lineHeight: 1.05,
                  letterSpacing: "-0.02em",
                  color: emailTheme.ink,
                }}
              >
                {payload.firstName}
                <br />
                {payload.lastName}
              </Text>
              <Text
                style={{
                  margin: "0 0 8px",
                  fontSize: "9px",
                  fontWeight: 600,
                  color: emailTheme.muted,
                }}
              >
                {text.personLine}
              </Text>
              <Text
                style={{
                  margin: 0,
                  display: "inline-block",
                  backgroundColor: emailTheme.surface,
                  borderRadius: "6px",
                  padding: "4px 8px",
                  fontSize: "9px",
                  fontWeight: 700,
                  color: emailTheme.muted,
                }}
              >
                {text.referencePrefix}
                <span
                  dir="ltr"
                  style={{
                    ...padStart("5px"),
                    unicodeBidi: "isolate",
                    fontFamily: display,
                    fontSize: "11px",
                    fontWeight: 800,
                    color: emailTheme.ink,
                  }}
                >
                  {payload.reference}
                </span>
              </Text>
              <Row dir={dir} style={{ marginTop: "10px" }}>
                <Column style={{ verticalAlign: "bottom" }}>
                  <Text
                    style={{ margin: 0, fontSize: "8px", lineHeight: 1.3, color: emailTheme.muted }}
                  >
                    {text.personal}
                  </Text>
                </Column>
                <Column style={{ width: "34px", verticalAlign: "bottom", textAlign: end }}>
                  <Img
                    src={chrome.logoUrl}
                    width="30"
                    height="34"
                    alt=""
                    style={{ display: "inline-block" }}
                  />
                </Column>
              </Row>
            </Column>
          </Row>
        </Section>
      </Section>
    </Section>
  );
}

/**
 * Queued in the registration transaction (dedupe `card:<registrationId>`): the card
 * itself (as in the account), its signed QR as a PNG when the event has the option,
 * a button to the card page and an add-to-calendar link.
 */
export const registrationCardTemplate = defineTemplate({
  payloadSchema: registrationCardPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.registrationCard",
    });
    const values = { title: payload.eventTitle, appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    if (!("cardUrl" in payload))
      return {
        subject: t("subject", values),
        element: (
          <EmailLayout chrome={shared}>
            <CardReminderContent chrome={shared} title={t("title")} intro={t("intro", values)}>
              <EmailAction href={payload.eventUrl}>{t("action")}</EmailAction>
            </CardReminderContent>
          </EmailLayout>
        ),
      };

    const card = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "card",
    });
    const format = getAppFormatter({ locale, timeZone: payload.timeZone });
    const startsAt = new Date(payload.startsAt);
    const text: CardText = {
      label: card("label"),
      entry: payload.isFree ? card("free") : (payload.priceText ?? card("paid")),
      day: format.dateTime(startsAt, "eventDayNumber"),
      month: format.dateTime(startsAt, "eventMonthShort").replace(".", ""),
      date: [card("date"), format.dateTime(startsAt, "cardDate")],
      time: [card("time"), format.dateTime(startsAt, "eventTime")],
      venue: [
        card("venue"),
        payload.isOnline ? card("online") : (payload.venue ?? card("venueTbc")),
      ],
      participant: card("participant"),
      personLine: payload.organizerName
        ? card("personLineWith", { organizer: payload.organizerName })
        : card("personLine"),
      referencePrefix: card("referencePrefix"),
      personal: card("personal"),
      manualTitle: card("manual.title"),
      manualHint: card("manual.hint"),
      qrAlt: card("qrLabel"),
    };
    const dir = getDirection(locale);
    const ends = payload.endsAt
      ? format.dateTime(new Date(payload.endsAt), "cardDate")
      : text.date[1];
    const dateRange =
      text.date[1] === ends ? ends : card("design.dateRange", { starts: text.date[1], ends });
    return {
      subject: t("cardSubject", values),
      textLead: t("cardPreview", { ...values, date: text.date[1], time: text.time[1] }),
      element: (
        <EmailLayout
          chrome={{
            ...shared,
            preview: t("cardPreview", { ...values, date: text.date[1], time: text.time[1] }),
          }}
        >
          <CardReminderContent
            chrome={shared}
            title={t("cardTitle", { name: payload.firstName })}
            intro={t("cardIntro", values)}
          >
            {payload.design?.version === 2 ? (
              <ArtworkPlateEmailCard
                chrome={shared}
                design={payload.design}
                artworkUrl={deliveryUrl("card_art_screen", payload.design.artworkPublicId)}
                cardUrl={payload.cardUrl}
                qrImageUrl={payload.qrImageUrl}
                qrAlt={text.qrAlt}
                name={`${payload.firstName} ${payload.lastName}`}
                dateTime={`${text.date[1]} · ${text.time[1]}`}
                reference={`${text.referencePrefix} ${payload.reference}`}
              />
            ) : payload.design ? (
              <DesignedEmailCard
                chrome={shared}
                design={payload.design}
                artworkUrl={
                  payload.design.artworkPublicId
                    ? deliveryUrl("cover_page", payload.design.artworkPublicId)
                    : null
                }
                organizerLogoUrl={payload.organizerLogoUrl}
                organizerName={payload.organizerName}
                qrImageUrl={payload.qrImageUrl}
                qrAlt={text.qrAlt}
                name={`${payload.firstName} ${payload.lastName}`}
                title={payload.eventTitle}
                dates={`${dateRange} · ${text.time[1]}`}
                venue={text.venue[1]}
                reference={`${text.referencePrefix} ${payload.reference}`}
              />
            ) : (
              <CardBlock chrome={shared} payload={payload} text={text} />
            )}
            <EmailAction href={payload.cardUrl}>{t("openCard")}</EmailAction>
            <EmailAction href={payload.calendarUrl} variant="secondary">
              {t("calendar")}
            </EmailAction>
            <Text
              dir={dir}
              style={{
                margin: "20px 0 0",
                padding: "14px 16px",
                borderRadius: emailTheme.blockRadius,
                backgroundColor: emailTheme.sky,
                fontSize: "14px",
                lineHeight: 1.5,
              }}
            >
              {t("offlineNote")}
            </Text>
            <Text
              dir={dir}
              style={{ margin: "16px 0 0", fontSize: "13px", color: emailTheme.muted }}
            >
              {`${t("cancelHint")} `}
              <Link
                href={payload.cancelUrl ?? payload.cardUrl}
                style={{ color: emailTheme.ink, fontWeight: 700 }}
              >
                {t("cancelLink")}
              </Link>
            </Text>
          </CardReminderContent>
        </EmailLayout>
      ),
    };
  },
});
