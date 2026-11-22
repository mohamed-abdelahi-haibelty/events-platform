import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { GoodNewsContent } from "./patterns";

export const sponsorInquiryReceivedPayloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
});

/** A short acknowledgement to the sponsor: the message went to the organizer. */
export const sponsorInquiryReceivedTemplate = defineTemplate({
  payloadSchema: sponsorInquiryReceivedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.sponsorInquiryReceived",
    });
    const values = { title: payload.eventTitle, appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <Text style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 }}>
              {t("next")}
            </Text>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
