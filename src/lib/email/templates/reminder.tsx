import { createTranslator } from "next-intl";
import { Link, Text } from "react-email";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { getDirection } from "../../i18n/direction";
import { getAppFormatter } from "../../i18n/format";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { CardReminderContent, EmailAction } from "./patterns";
import { emailTheme } from "./theme";

const httpUrl = z.url({ protocol: /^https?$/ });

/** Everything the reminder shows, written when the daily job queues it. */
export const reminderPayloadSchema = z.object({
  kind: z.enum(["d3", "d1"]),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  startsAt: z.iso.datetime({ offset: true }),
  timeZone: z.string().min(1).max(64),
  /** Venue and city; null when online or not announced yet. */
  venue: z.string().trim().min(1).max(400).nullable(),
  isOnline: z.boolean(),
  /** A maps search for the venue; null when online or nothing to search for. */
  mapUrl: z.url({ protocol: /^https$/ }).nullable(),
  cardUrl: httpUrl,
  calendarUrl: httpUrl,
  /** One-click "turn off reminders" (signed, no login). */
  turnOffUrl: httpUrl,
});

const line = { margin: "6px 0 0", fontSize: "15px", lineHeight: 1.5 } as const;
const link = { color: emailTheme.ink, fontWeight: 700 } as const;

/**
 * Sent before an event (D-3, D-1) to confirmed registrants with reminders on. Says the
 * date rather than "tomorrow", because a busy outbox may deliver it later than planned.
 */
export const reminderTemplate = defineTemplate({
  payloadSchema: reminderPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: payload.timeZone,
      namespace: "email.reminder",
    });
    const card = createTranslator({ locale, messages, formats, namespace: "card" });
    const format = getAppFormatter({ locale, timeZone: payload.timeZone });
    const startsAt = new Date(payload.startsAt);
    const date = format.dateTime(startsAt, "eventDate");
    const time = format.dateTime(startsAt, "eventTime");
    const values = { title: payload.eventTitle, date, time, appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    const venue = payload.isOnline ? card("online") : (payload.venue ?? card("venueTbc"));
    const dir = getDirection(locale);
    return {
      subject: t("subject", values),
      textLead: t("preview", values),
      element: (
        <EmailLayout chrome={shared}>
          <CardReminderContent
            chrome={shared}
            title={payload.eventTitle}
            intro={payload.kind === "d3" ? t("introSoon", values) : t("introTomorrow", values)}
          >
            <Text dir={dir} style={{ ...line, marginTop: "16px" }}>
              <strong>
                {card("date")}
                {t("labelSuffix")}
              </strong>{" "}
              {date}
            </Text>
            <Text dir={dir} style={line}>
              <strong>
                {card("time")}
                {t("labelSuffix")}
              </strong>{" "}
              <span dir="ltr">{time}</span>
            </Text>
            <Text dir={dir} style={line}>
              <strong>
                {card("venue")}
                {t("labelSuffix")}
              </strong>{" "}
              {venue}
              {payload.mapUrl ? (
                <>
                  {" · "}
                  <Link href={payload.mapUrl} style={link}>
                    {t("map")}
                  </Link>
                </>
              ) : null}
            </Text>
            <EmailAction href={payload.cardUrl}>{t("openCard")}</EmailAction>
            <EmailAction href={payload.calendarUrl} variant="secondary">
              {t("calendar")}
            </EmailAction>
            <Text dir={dir} style={{ margin: "20px 0 0", fontSize: "13px", lineHeight: 1.5 }}>
              {t("turnOffHint")}{" "}
              <Link href={payload.turnOffUrl} style={link}>
                {t("turnOff")}
              </Link>
            </Text>
          </CardReminderContent>
        </EmailLayout>
      ),
    };
  },
});
