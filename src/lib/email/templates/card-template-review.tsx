import { createTranslator } from "next-intl";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { defineTemplate, type TemplateContext } from "./define";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";

const reviewPayloadSchema = z.object({
  eventId: z.uuid(),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
});

function content(
  payload: z.infer<typeof reviewPayloadSchema>,
  { locale, messages, chrome }: TemplateContext,
  approved: boolean,
) {
  const t = createTranslator({ locale, messages, formats, namespace: "email.cardTemplate" });
  const values = { title: payload.eventTitle };
  const subject = approved ? t("approvedSubject", values) : t("reviewSubject", values);
  const intro = approved ? t("approvedIntro", values) : t("reviewIntro", values);
  const shared = {
    ...chrome,
    headerLabel: t("label"),
    preview: intro,
    reason: t("reason"),
  };
  const url = new URL(
    `/${locale}/organizer/events/${payload.eventId}/card-template`,
    publicEnv.NEXT_PUBLIC_APP_URL,
  ).href;
  return {
    subject,
    element: (
      <EmailLayout chrome={shared}>
        <GoodNewsContent chrome={shared} title={subject} intro={intro}>
          <EmailAction href={url}>{approved ? t("approvedAction") : t("reviewAction")}</EmailAction>
        </GoodNewsContent>
      </EmailLayout>
    ),
  };
}

export const cardTemplateReadyForReview = defineTemplate({
  payloadSchema: reviewPayloadSchema,
  build: (payload, context) => content(payload, context, false),
});

export const cardTemplateApproved = defineTemplate({
  payloadSchema: reviewPayloadSchema,
  build: (payload, context) => content(payload, context, true),
});
