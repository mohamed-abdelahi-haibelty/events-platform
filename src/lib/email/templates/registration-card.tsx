import { createTranslator } from "next-intl";
import { Column, Img, Link, Row, Section, Text } from "react-email";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { getDirection } from "../../i18n/direction";
import { getAppFormatter } from "../../i18n/format";
import { formats } from "../../i18n/formats";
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
  date: [string, string];
  time: [string, string];
  venue: [string, string];
  participant: string;
  personLine: string;
  referencePrefix: string;
  manualTitle: string;
  manualHint: string;
  qrAlt: string;
};

const small = { margin: 0, fontSize: "11px", fontWeight: 800, letterSpacing: "0.08em" } as const;

/** The card as email-safe tables: lime top with the event, white stub with the person. */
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
  const tile = (label: string, value: string, ltr = false) => (
    <Column
      style={{
        backgroundColor: emailTheme.tile,
        borderRadius: "12px",
        padding: "10px 12px",
        verticalAlign: "top",
      }}
    >
      <Text style={{ ...small, color: emailTheme.muted, textTransform: "uppercase" }}>{label}</Text>
      <Text
        style={{ margin: "4px 0 0", fontSize: "14px", fontWeight: 700, color: emailTheme.ink }}
        {...(ltr ? { dir: "ltr" } : {})}
      >
        {value}
      </Text>
    </Column>
  );
  const gap = <Column style={{ width: "8px" }} />;
  return (
    <Section
      dir={dir}
      style={{
        marginTop: "20px",
        borderRadius: emailTheme.tileRadius,
        overflow: "hidden",
        backgroundColor: emailTheme.tile,
        border: `1px solid ${emailTheme.line}`,
        textAlign: align,
      }}
    >
      <Section dir={dir} style={{ backgroundColor: emailTheme.accent, padding: "20px" }}>
        <Row dir={dir}>
          <Column style={{ verticalAlign: "middle" }}>
            <Img src={chrome.logoUrl} width="30" height="34" alt="" />
            <Text
              style={{
                margin: 0,
                fontFamily: fontFor(chrome.locale, true),
                fontWeight: 800,
                fontSize: "16px",
                color: emailTheme.ink,
              }}
            >
              {chrome.appName}
            </Text>
          </Column>
          {payload.organizerName ? (
            <Column style={{ verticalAlign: "middle", textAlign: end }}>
              {payload.organizerLogoUrl ? (
                <Img
                  src={payload.organizerLogoUrl}
                  width="32"
                  height="32"
                  alt=""
                  style={{ display: "inline-block", verticalAlign: "middle" }}
                />
              ) : null}
              <span
                style={{
                  display: "inline-block",
                  backgroundColor: emailTheme.tile,
                  borderRadius: "9999px",
                  padding: "6px 12px",
                  fontSize: "13px",
                  fontWeight: 700,
                  color: emailTheme.ink,
                }}
              >
                {payload.organizerName}
              </span>
            </Column>
          ) : null}
        </Row>
        <Row dir={dir} style={{ marginTop: "14px" }}>
          <Column>
            <Text style={{ ...small, color: emailTheme.ink, textTransform: "uppercase" }}>
              {text.label}
            </Text>
          </Column>
          <Column style={{ textAlign: end }}>
            <span
              style={{
                display: "inline-block",
                backgroundColor: emailTheme.ink,
                color: emailTheme.tile,
                borderRadius: "9999px",
                padding: "4px 10px",
                fontSize: "12px",
                fontWeight: 700,
              }}
            >
              {text.entry}
            </span>
          </Column>
        </Row>
        <Text
          style={{
            margin: "16px 0 14px",
            fontFamily: fontFor(chrome.locale, true),
            fontWeight: 800,
            fontSize: "26px",
            lineHeight: 1.1,
            color: emailTheme.ink,
          }}
        >
          {payload.eventTitle}
        </Text>
        <Row dir={dir}>
          {tile(...text.date)}
          {gap}
          {tile(...text.time, true)}
          {gap}
          {tile(...text.venue)}
        </Row>
      </Section>
      <Section dir={dir} style={{ padding: "20px", borderTop: `2px dashed ${emailTheme.line}` }}>
        <Row dir={dir}>
          <Column style={{ width: "184px", verticalAlign: "top" }}>
            {payload.qrImageUrl ? (
              <Img
                src={payload.qrImageUrl}
                width="168"
                height="168"
                alt={text.qrAlt}
                style={{
                  display: "block",
                  border: `1px solid ${emailTheme.line}`,
                  borderRadius: "12px",
                }}
              />
            ) : (
              <Section
                style={{ backgroundColor: emailTheme.sky, borderRadius: "12px", padding: "14px" }}
              >
                <Text style={{ margin: 0, fontSize: "13px", fontWeight: 800 }}>
                  {text.manualTitle}
                </Text>
                <Text
                  dir="ltr"
                  style={{
                    margin: "10px 0",
                    fontSize: "22px",
                    fontWeight: 800,
                    color: emailTheme.ink,
                  }}
                >
                  {`${text.referencePrefix} ${payload.reference}`}
                </Text>
                <Text style={{ margin: 0, fontSize: "12px", lineHeight: 1.4 }}>
                  {text.manualHint}
                </Text>
              </Section>
            )}
          </Column>
          <Column
            style={{
              verticalAlign: "top",
              ...(dir === "rtl" ? { paddingRight: "12px" } : { paddingLeft: "12px" }),
            }}
          >
            <Text style={{ ...small, color: emailTheme.muted, textTransform: "uppercase" }}>
              {text.participant}
            </Text>
            <Text
              style={{
                margin: "8px 0",
                fontFamily: fontFor(chrome.locale, true),
                fontWeight: 800,
                fontSize: "24px",
                lineHeight: 1.1,
                color: emailTheme.ink,
              }}
            >
              {payload.firstName}
              <br />
              {payload.lastName}
            </Text>
            <Text style={{ margin: "0 0 10px", fontSize: "13px", color: emailTheme.muted }}>
              {text.personLine}
            </Text>
            <Text
              dir="ltr"
              style={{
                margin: 0,
                display: "inline-block",
                backgroundColor: emailTheme.surface,
                borderRadius: "10px",
                padding: "6px 12px",
                fontSize: "15px",
                fontWeight: 800,
                color: emailTheme.ink,
              }}
            >
              {`${text.referencePrefix} ${payload.reference}`}
            </Text>
          </Column>
        </Row>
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
      manualTitle: card("manual.title"),
      manualHint: card("manual.hint"),
      qrAlt: card("qrLabel"),
    };
    const dir = getDirection(locale);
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
            <CardBlock chrome={shared} payload={payload} text={text} />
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
              <Link href={payload.cardUrl} style={{ color: emailTheme.ink, fontWeight: 700 }}>
                {t("cancelLink")}
              </Link>
            </Text>
          </CardReminderContent>
        </EmailLayout>
      ),
    };
  },
});
