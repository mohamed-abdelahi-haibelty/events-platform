import { createTranslator } from "next-intl";
import { Link, Text } from "react-email";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { getAppFormatter } from "../../i18n/format";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { absoluteUrl } from "./links";
import { BadNewsContent, EmailAction } from "./patterns";
import { emailTheme } from "./theme";

const httpUrl = z.url({ protocol: /^https?$/ });

export const registrationCancelledPayloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  startsAt: z.iso.datetime({ offset: true }),
  timeZone: z.string().min(1).max(64),
  /** Venue and city, or null for an online event. */
  venue: z.string().trim().min(1).max(400).nullable(),
  cancelledAt: z.iso.datetime({ offset: true }),
  /** The event page, where the person can register again while places remain. */
  eventUrl: httpUrl,
});

/**
 * Sent through the outbox when participants cancel their own registration: the place
 * is released and the card no longer works.
 */
export const registrationCancelledTemplate = defineTemplate({
  payloadSchema: registrationCancelledPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: payload.timeZone,
      namespace: "email.registrationCancelled",
    });
    const format = getAppFormatter({ locale, timeZone: payload.timeZone });
    const startsAt = new Date(payload.startsAt);
    const values = { title: payload.eventTitle };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview"),
      reason: t("reason", values),
    };
    const when = [
      format.dateTime(startsAt, "cardDate"),
      format.dateTime(startsAt, "eventTime"),
      payload.venue,
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <BadNewsContent
            chrome={shared}
            title={payload.eventTitle}
            intro={when}
            label={t("cancelledOn", {
              date: format.dateTime(new Date(payload.cancelledAt), "eventDayMonth"),
            })}
          >
            <Text style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 }}>
              {t("body")}
            </Text>
            <EmailAction href={absoluteUrl(locale, "/events")}>{t("action")}</EmailAction>
            <Text style={{ margin: "20px 0 0", fontSize: "13px", lineHeight: 1.5 }}>
              {t("mistake")}{" "}
              <Link href={payload.eventUrl} style={{ color: emailTheme.ink, fontWeight: 700 }}>
                {t("registerAgain")}
              </Link>
            </Text>
          </BadNewsContent>
        </EmailLayout>
      ),
    };
  },
});
