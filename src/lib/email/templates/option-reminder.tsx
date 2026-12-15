import { createTranslator } from "next-intl";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";

export const optionReminderPayloadSchema = z.object({
  eventId: z.uuid(),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  /** `early` some days ahead, `late` just before, `crowd` once many people registered. */
  kind: z.enum(["early", "late", "crowd"]),
  /** Calendar days until the event, in its time zone. */
  days: z.int().min(1).max(366),
  registered: z.int().nonnegative().max(10_000_000),
});

/**
 * The owner of an upcoming event without the QR option, from the daily job: what it
 * would change at the door, and a link to the event's options, where one tap asks for
 * it. At most one per kind and event (see `features/options/reminders.ts`).
 */
export const optionReminderTemplate = defineTemplate({
  payloadSchema: optionReminderPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({ locale, messages, formats, namespace: "email.optionReminder" });
    const values = {
      title: payload.eventTitle,
      days: payload.days,
      count: payload.registered,
      appName: chrome.appName,
    };
    const subjects = {
      early: t("subject.early", values),
      late: t("subject.late", values),
      crowd: t("subject.crowd", values),
    };
    const intros = {
      early: t("intro.early", values),
      late: t("intro.late", values),
      crowd: t("intro.crowd", values),
    };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview"),
      reason: t("reason", values),
    };
    const optionsUrl = new URL(
      `/${locale}/organizer/events/${payload.eventId}/options?from=reminder`,
      publicEnv.NEXT_PUBLIC_APP_URL,
    ).href;
    return {
      subject: subjects[payload.kind],
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent
            chrome={shared}
            title={t("title")}
            intro={`${intros[payload.kind]} ${t("how")}`}
          >
            <EmailAction href={optionsUrl}>{t("action")}</EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
