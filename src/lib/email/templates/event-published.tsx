import { createTranslator } from "next-intl";
import { Link, Text } from "react-email";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";

const webUrl = z.url({ protocol: /^https?$/ });

export const eventPublishedPayloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  /** The public page, in the organizer's language. */
  eventUrl: webUrl,
  /** Share links built by the publisher (each carries its own `utm_source`). */
  share: z.object({ whatsapp: webUrl, facebook: webUrl, telegram: webUrl, x: webUrl }),
});

const SHARE_ORDER = ["whatsapp", "facebook", "telegram", "x"] as const;

/** Sent through the outbox when an administrator publishes an organizer's event. */
export const eventPublishedTemplate = defineTemplate({
  payloadSchema: eventPublishedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.eventPublished",
    });
    const values = { title: payload.eventTitle, appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    const labels = {
      whatsapp: t("whatsapp"),
      facebook: t("facebook"),
      telegram: t("telegram"),
      x: t("x"),
    };
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <EmailAction href={payload.eventUrl}>{t("action")}</EmailAction>
            <Text style={{ margin: "20px 0 0", fontSize: "15px", lineHeight: 1.5 }}>
              {t("shareIntro")}
            </Text>
            <Text style={{ margin: "8px 0 0", fontSize: "15px", lineHeight: 1.8 }}>
              {SHARE_ORDER.map((channel, index) => (
                <span key={channel}>
                  {index > 0 ? " · " : null}
                  <Link
                    href={payload.share[channel]}
                    style={{ color: "inherit", fontWeight: 700, textDecoration: "underline" }}
                  >
                    {labels[channel]}
                  </Link>
                </span>
              ))}
            </Text>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
