import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { EVENT_AUTHORING, ORGANIZER } from "../../config";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { absoluteUrl } from "./links";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";

export const claimReceivedPayloadSchema = z.object({
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  /** The claimed event's address, for "Voir ma revendication" (absent in older rows). */
  eventSlug: z.string().trim().min(1).max(200).optional(),
  organizationName: z.string().trim().min(1).max(ORGANIZER.nameMaxLength),
  /** A pending organizer's claim waits for the organizer's own verification too. */
  organizerApproved: z.boolean(),
});

/** Sent through the outbox when an organizer claims an event added by the platform. */
export const claimReceivedTemplate = defineTemplate({
  payloadSchema: claimReceivedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.claimReceived",
    });
    const values = {
      title: payload.eventTitle,
      name: payload.organizationName,
      appName: chrome.appName,
    };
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
            <Text style={{ margin: "12px 0 0", fontSize: "15px", lineHeight: 1.5 }}>
              {payload.organizerApproved ? t("next") : t("nextPendingOrganizer")}
            </Text>
            {payload.eventSlug ? (
              <EmailAction
                href={`${absoluteUrl(locale, "/claim")}?event=${encodeURIComponent(payload.eventSlug)}`}
                variant="secondary"
              >
                {t("action")}
              </EmailAction>
            ) : null}
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
