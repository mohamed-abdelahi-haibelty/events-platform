import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { ORGANIZER } from "../../config";
import { serverEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { absoluteUrl } from "./links";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";

export const organizerApplicationReceivedPayloadSchema = z.object({
  organizationName: z.string().trim().min(1).max(ORGANIZER.nameMaxLength),
});

/**
 * Sent through the outbox when an application (or a resubmission) is received. A reply
 * reaches the team when its address is configured (the request page says so too).
 */
export const organizerApplicationReceivedTemplate = defineTemplate({
  payloadSchema: organizerApplicationReceivedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.organizerApplicationReceived",
    });
    const values = { name: payload.organizationName, appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    const contact = serverEnv.AGENCY_CONTACT_EMAIL;
    return {
      subject: t("subject", values),
      ...(contact ? { replyTo: contact } : {}),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <Text style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 }}>
              {t("next", { hours: ORGANIZER.reviewHours })}
            </Text>
            <EmailAction href={absoluteUrl(locale, "/profile/organizer")} variant="secondary">
              {t("action")}
            </EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
