import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { ADMIN, EVENT_AUTHORING } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { BadNewsContent, EmailAction } from "./patterns";

export const eventReturnedPayloadSchema = z.object({
  eventId: z.uuid(),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  /** The administrator's reason, shown as written. */
  reason: z.string().trim().min(1).max(ADMIN.reasonMaxLength),
});

/** Sent through the outbox when an administrator returns a submitted event, with the reason. */
export const eventReturnedTemplate = defineTemplate({
  payloadSchema: eventReturnedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.eventReturned",
    });
    const values = { title: payload.eventTitle, appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    // Workspace addresses are the same in every language.
    const editUrl = new URL(
      `/${locale}/organizer/events/${payload.eventId}`,
      publicEnv.NEXT_PUBLIC_APP_URL,
    ).href;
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
            <EmailAction href={editUrl}>{t("action")}</EmailAction>
          </BadNewsContent>
        </EmailLayout>
      ),
    };
  },
});
