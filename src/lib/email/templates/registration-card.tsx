import { createTranslator } from "next-intl";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { CardReminderContent, EmailAction } from "./patterns";

export const registrationCardPayloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  /** The public event page, in the registrant's language. */
  eventUrl: z.url({ protocol: /^https?$/ }),
});

/**
 * Queued in the registration transaction (dedupe `card:<registrationId>`): the
 * registration is confirmed. The card itself joins this email when cards exist.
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
  },
});
