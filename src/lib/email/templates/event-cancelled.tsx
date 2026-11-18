import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { getAppFormatter } from "../../i18n/format";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { absoluteUrl } from "./links";
import { BadNewsContent, EmailAction } from "./patterns";

export const eventCancelledPayloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  startsAt: z.iso.datetime({ offset: true }),
  timeZone: z.string().min(1).max(64),
});

/**
 * Sent through the outbox to every confirmed registrant when the organizer or an
 * administrator cancels an event: it will not take place and the card no longer works.
 */
export const eventCancelledTemplate = defineTemplate({
  payloadSchema: eventCancelledPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: payload.timeZone,
      namespace: "email.eventCancelled",
    });
    const format = getAppFormatter({ locale, timeZone: payload.timeZone });
    const startsAt = new Date(payload.startsAt);
    const values = { title: payload.eventTitle };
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
            intro={t("intro", {
              title: payload.eventTitle,
              date: format.dateTime(startsAt, "eventDate"),
            })}
          >
            <Text style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 }}>
              {t("body")}
            </Text>
            <EmailAction href={absoluteUrl(locale, "/events")}>{t("action")}</EmailAction>
          </BadNewsContent>
        </EmailLayout>
      ),
    };
  },
});
