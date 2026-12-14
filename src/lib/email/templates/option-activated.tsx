import { createTranslator } from "next-intl";
import { z } from "zod";

import { EVENT_AUTHORING } from "../../config";
import { publicEnv } from "../../env";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { EmailLayout } from "./layout";
import { EmailAction, GoodNewsContent } from "./patterns";

export const optionActivatedPayloadSchema = z.object({
  eventId: z.uuid(),
  eventTitle: z.string().trim().min(1).max(EVENT_AUTHORING.titleMaxLength),
  option: z.enum(["qr_scan", "custom_card"]),
});

/** Sent through the outbox when an administrator activates a paid option: what to do next. */
export const optionActivatedTemplate = defineTemplate({
  payloadSchema: optionActivatedPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.optionActivated",
    });
    const names = { qr_scan: t("names.qrScan"), custom_card: t("names.customCard") };
    const values = {
      title: payload.eventTitle,
      option: names[payload.option],
      appName: chrome.appName,
    };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview", values),
      reason: t("reason", values),
    };
    // The next task, not the options page: invite scan agents, or design the card.
    const next = {
      qr_scan: { path: "scan-agents", label: t("actionQr") },
      custom_card: { path: "card", label: t("actionCard") },
    }[payload.option];
    const nextUrl = new URL(
      `/${locale}/organizer/events/${payload.eventId}/${next.path}`,
      publicEnv.NEXT_PUBLIC_APP_URL,
    ).href;
    const intro = { qr_scan: t("introQr", values), custom_card: t("introCard", values) };
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <GoodNewsContent chrome={shared} title={t("title")} intro={intro[payload.option]}>
            <EmailAction href={nextUrl}>{next.label}</EmailAction>
          </GoodNewsContent>
        </EmailLayout>
      ),
    };
  },
});
