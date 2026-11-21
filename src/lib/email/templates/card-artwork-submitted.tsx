import { createTranslator } from "next-intl";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { absoluteUrl } from "./links";
import { EmailLayout } from "./layout";
import { ActionRequiredContent, EmailAction } from "./patterns";

/** Administrators: a card design request is waiting (at most one email a day each). */
export const cardArtworkSubmittedTemplate = defineTemplate({
  payloadSchema: z.object({
    eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  }),
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({ locale, messages, formats, namespace: "email.cardArtwork" });
    const values = { title: payload.eventTitle };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("intro", values),
      reason: t("reason"),
    };
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <ActionRequiredContent
            chrome={shared}
            title={t("subject", values)}
            intro={t("intro", values)}
          >
            <EmailAction href={absoluteUrl(locale, "/admin/templates")}>{t("action")}</EmailAction>
          </ActionRequiredContent>
        </EmailLayout>
      ),
    };
  },
});
