import { createTranslator } from "next-intl";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";

const count = z.int().nonnegative().max(10_000_000);

export const reportReadyPayloadSchema = z.object({
  eventId: z.uuid(),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  registered: count,
  /** People present on at least one day; null without the paid scanning option. */
  present: count.nullable(),
});

/** Queued by the daily job the day after an event ends: headline numbers and a link. */
export const reportReadyTemplate = defineTemplate({
  payloadSchema: reportReadyPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.reportReady",
    });
    const values = { title: payload.eventTitle, appName: chrome.appName };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    const reportUrl = new URL(
      `/${locale}/organizer/events/${payload.eventId}/report`,
      publicEnv.NEXT_PUBLIC_APP_URL,
    ).href;
    const registered = t("registered", { count: payload.registered });
    const headline =
      payload.present === null
        ? registered
        : `${registered} · ${t("present", {
            count: payload.present,
            rate: payload.registered ? payload.present / payload.registered : 0,
          })}`;
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent
            chrome={shared}
            title={t("title")}
            intro={`${t("intro", values)} ${headline}`}
          >
            <EmailAction href={reportUrl}>{t("action")}</EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
