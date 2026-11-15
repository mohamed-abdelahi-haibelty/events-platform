import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { ADMIN, ORGANIZER } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { absoluteUrl } from "./links";
import { EmailLayout } from "./layout";
import { BadNewsContent, EmailAction } from "./patterns";

export const organizerRejectedPayloadSchema = z.object({
  organizationName: z.string().trim().min(1).max(ORGANIZER.nameMaxLength),
  /** The administrator's reason, shown as written. */
  reason: z.string().trim().min(1).max(ADMIN.reasonMaxLength),
});

/** Sent through the outbox when an administrator refuses an application, with the reason. */
export const organizerRejectedTemplate = defineTemplate({
  payloadSchema: organizerRejectedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.organizerRejected",
    });
    const values = { name: payload.organizationName, appName: chrome.appName };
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
            reason={{ label: t("reasonTitle"), text: payload.reason }}
          >
            <Text style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 }}>
              {t("next")}
            </Text>
            <EmailAction href={absoluteUrl(locale, "/become-organizer")}>{t("action")}</EmailAction>
          </BadNewsContent>
        </EmailLayout>
      ),
    };
  },
});
