import { createTranslator } from "next-intl";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { CardReminderContent, EmailAction } from "./patterns";

const payloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  cardUrl: z.url({ protocol: /^https?$/ }),
});

export const registrationCardUpdatedTemplate = defineTemplate({
  payloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({ locale, messages, formats, namespace: "email.updatedCard" });
    const subject = t("subject", { event: payload.eventTitle });
    const intro = t("intro", { event: payload.eventTitle });
    const shared = { ...chrome, headerLabel: t("label"), preview: intro, reason: t("reason") };
    return {
      subject,
      element: (
        <EmailLayout chrome={shared}>
          <CardReminderContent chrome={shared} title={subject} intro={intro}>
            <EmailAction href={payload.cardUrl}>{t("action")}</EmailAction>
          </CardReminderContent>
        </EmailLayout>
      ),
    };
  },
});
