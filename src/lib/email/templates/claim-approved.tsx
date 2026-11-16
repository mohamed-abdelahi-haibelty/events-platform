import { createTranslator } from "next-intl";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";

export const claimApprovedPayloadSchema = z.object({
  eventId: z.uuid(),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
});

/** Sent through the outbox when a claim is approved: the organizer now manages the event. */
export const claimApprovedTemplate = defineTemplate({
  payloadSchema: claimApprovedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.claimApproved",
    });
    const values = { title: payload.eventTitle, appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    // Workspace addresses are the same in every language.
    const editUrl = new URL(
      `/${locale}/organizer/events/${payload.eventId}`,
      publicEnv.NEXT_PUBLIC_APP_URL,
    ).href;
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent chrome={shared} title={t("title")} intro={t("intro", values)}>
            <EmailAction href={editUrl}>{t("action")}</EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
