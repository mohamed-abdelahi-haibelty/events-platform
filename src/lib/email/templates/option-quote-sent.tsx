import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { AGENCY_NAME, EVENT_AUTHORING, OPTIONS } from "../../config";
import { publicEnv } from "../../env";
import { getAppFormatter } from "../../i18n/format";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { ActionRequiredContent, EmailAction } from "./patterns";

export const optionQuoteSentPayloadSchema = z.object({
  eventId: z.uuid(),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  option: z.enum(["qr_scan", "custom_card"]),
  /** Minor units (two decimals). */
  amount: z.int().positive().max(OPTIONS.maxQuoteMinorUnits),
  currency: z.string().regex(/^[A-Z]{3}$/),
  validUntil: z.iso.date().nullable(),
  note: z.string().trim().min(1).max(OPTIONS.quoteNoteMaxLength).nullable(),
});

/** Sent through the outbox when an administrator sends a quote for a paid option. */
export const optionQuoteSentTemplate = defineTemplate({
  payloadSchema: optionQuoteSentPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.optionQuoteSent",
    });
    const names = { qr_scan: t("names.qrScan"), custom_card: t("names.customCard") };
    const format = getAppFormatter({ locale, timeZone: "UTC" });
    const amount = format.number(payload.amount / 100, {
      style: "currency",
      currency: payload.currency,
      numberingSystem: "latn",
    });
    const values = {
      title: payload.eventTitle,
      option: names[payload.option],
      appName: chrome.appName,
    };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    // Workspace addresses are the same in every language.
    const optionsUrl = new URL(
      `/${locale}/organizer/events/${payload.eventId}/options`,
      publicEnv.NEXT_PUBLIC_APP_URL,
    ).href;
    const text = { margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 } as const;
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <ActionRequiredContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <Text style={{ ...text, fontSize: "20px", fontWeight: 800 }}>
              <span dir="ltr">{amount}</span>
            </Text>
            {payload.validUntil ? (
              <Text style={text}>
                {t("validUntil", {
                  date: format.dateTime(
                    new Date(`${payload.validUntil}T12:00:00Z`),
                    "eventCardDate",
                  ),
                })}
              </Text>
            ) : null}
            {payload.note ? (
              <Text style={{ ...text, whiteSpace: "pre-line" }} dir="auto">
                {payload.note}
              </Text>
            ) : null}
            <Text style={text}>{t("howToPay", { agency: AGENCY_NAME })}</Text>
            <EmailAction href={optionsUrl}>{t("action")}</EmailAction>
          </ActionRequiredContent>
        </EmailLayout>
      ),
    };
  },
});
