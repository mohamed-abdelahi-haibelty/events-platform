import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { EVENT_AUTHORING, SPONSOR_INQUIRIES } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { ActionRequiredContent, EmailAction } from "./patterns";

export const sponsorInquiryPayloadSchema = z.object({
  /** The organizer's inbox for this inquiry; null for an event added by the platform. */
  inboxEventId: z.uuid().nullable(),
  inquiryId: z.uuid(),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  name: z.string().min(1).max(SPONSOR_INQUIRIES.nameMaxLength),
  company: z.string().min(1).max(SPONSOR_INQUIRIES.companyMaxLength),
  email: z.email().max(SPONSOR_INQUIRIES.emailMaxLength),
  phone: z.string().max(40).nullable(),
  message: z.string().min(1).max(SPONSOR_INQUIRIES.messageMaxLength),
});

const paragraph = { margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 } as const;

/**
 * A sponsor's inquiry, sent to the event's sponsor contact (or the agency for an event
 * added by the platform). Replying answers the sponsor directly. Sponsor data only.
 */
export const sponsorInquiryTemplate = defineTemplate({
  payloadSchema: sponsorInquiryPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.sponsorInquiry",
    });
    const values = { title: payload.eventTitle, name: payload.name, company: payload.company };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    const inboxUrl = payload.inboxEventId
      ? new URL(
          `/${locale}/organizer/events/${payload.inboxEventId}/sponsors/${payload.inquiryId}`,
          publicEnv.NEXT_PUBLIC_APP_URL,
        ).href
      : null;
    return {
      subject: t("subject", values),
      replyTo: payload.email,
      element: (
        <EmailLayout chrome={shared}>
          <ActionRequiredContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <Text style={paragraph}>
              {t("from", values)}
              <br />
              {payload.email}
              {payload.phone ? (
                <>
                  <br />
                  {payload.phone}
                </>
              ) : null}
            </Text>
            <Text style={{ ...paragraph, whiteSpace: "pre-line" }}>{payload.message}</Text>
            <Text style={paragraph}>{t("reply")}</Text>
            {inboxUrl ? (
              <EmailAction href={inboxUrl} variant="secondary">
                {t("action")}
              </EmailAction>
            ) : null}
          </ActionRequiredContent>
        </EmailLayout>
      ),
    };
  },
});
