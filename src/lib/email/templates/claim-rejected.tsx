import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { ADMIN, EVENT_AUTHORING } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { BadNewsContent } from "./patterns";

export const claimRejectedPayloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  /**
   * The administrator's reason, shown as written; `null` when another organizer's
   * claim on the same event was approved (the email then says so).
   */
  reason: z.string().trim().min(1).max(ADMIN.reasonMaxLength).nullable(),
});

/** Sent through the outbox when a claim is refused, or superseded by an approved one. */
export const claimRejectedTemplate = defineTemplate({
  payloadSchema: claimRejectedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.claimRejected",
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
          <BadNewsContent
            chrome={shared}
            title={t("title")}
            intro={t("intro", values)}
            reason={{ label: t("reasonTitle"), text: payload.reason ?? t("superseded") }}
          >
            <Text style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 }}>
              {t("next")}
            </Text>
          </BadNewsContent>
        </EmailLayout>
      ),
    };
  },
});
