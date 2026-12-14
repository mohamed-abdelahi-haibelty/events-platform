import { createTranslator } from "next-intl";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { ActionRequiredContent, EmailAction } from "./patterns";

export const optionRequestedPayloadSchema = z.object({
  requestId: z.uuid(),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  organizerName: z.string().trim().min(1).max(200),
  options: z
    .array(z.enum(["qr_scan", "custom_card"]))
    .min(1)
    .max(2),
  /** E.164, the number to call back; null when the organizer gave none. */
  phone: z.string().max(40).nullable(),
});

/**
 * Administrators, at once: an organizer tapped "interested" and waits for a call. Sent
 * per request (not in the daily summary): calling back quickly is what sells.
 */
export const optionRequestedTemplate = defineTemplate({
  payloadSchema: optionRequestedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({ locale, messages, formats, namespace: "email.optionRequested" });
    const names = { qr_scan: t("names.qrScan"), custom_card: t("names.customCard") };
    const values = {
      organizer: payload.organizerName,
      title: payload.eventTitle,
      options: payload.options.map((option) => names[option]).join(" + "),
    };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("intro", values),
      reason: t("reason"),
    };
    // Isolated: a phone number stays left to right inside Arabic text.
    const call = payload.phone ? t("call", { phone: `⁦${payload.phone}⁩` }) : t("noPhone");
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <ActionRequiredContent
            chrome={shared}
            title={t("title", values)}
            intro={`${t("intro", values)} ${call}`}
          >
            <EmailAction
              href={
                new URL(
                  `/${locale}/admin/options/${payload.requestId}`,
                  publicEnv.NEXT_PUBLIC_APP_URL,
                ).href
              }
            >
              {t("action")}
            </EmailAction>
          </ActionRequiredContent>
        </EmailLayout>
      ),
    };
  },
});
