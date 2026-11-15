import { createTranslator } from "next-intl";
import { z } from "zod";

import { ORGANIZER } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { absoluteUrl } from "./links";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";

export const organizerApprovedPayloadSchema = z.object({
  organizationName: z.string().trim().min(1).max(ORGANIZER.nameMaxLength),
});

/** Sent through the outbox when an administrator verifies an organizer. */
export const organizerApprovedTemplate = defineTemplate({
  payloadSchema: organizerApprovedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.organizerApproved",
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
          <GoodNewsContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <EmailAction href={absoluteUrl(locale, "/organizer")}>{t("action")}</EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
