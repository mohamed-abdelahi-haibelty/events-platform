import { createTranslator } from "next-intl";
import { Text } from "react-email";
import { z } from "zod";

import { ADMIN_QUEUE_KEYS, ADMIN_QUEUES, type AdminQueueKey } from "../../admin/queues";
import { formats } from "../../i18n/formats";
import { defineTemplate } from "./define";
import { absoluteUrl } from "./links";
import { EmailLayout } from "./layout";
import { ActionRequiredContent, EmailAction } from "./patterns";

export const adminDailySummaryPayloadSchema = z.object({
  queues: z
    .array(z.object({ key: z.enum(ADMIN_QUEUE_KEYS), count: z.number().int().positive() }))
    .min(1)
    .max(ADMIN_QUEUE_KEYS.length),
});

/** The administrators' daily summary: waiting items per queue, each linking to its queue. */
export const adminDailySummaryTemplate = defineTemplate({
  payloadSchema: adminDailySummaryPayloadSchema,
  build(payload, { locale, messages, chrome }) {
    const t = createTranslator({
      locale,
      messages,
      formats,
      timeZone: "UTC",
      namespace: "email.adminSummary",
    });
    const tQueues = createTranslator({ locale, messages, formats, namespace: "admin.queues" });
    const labels: Record<AdminQueueKey, string> = {
      organizers: tQueues("organizers"),
      moderation: tQueues("moderation"),
      claims: tQueues("claims"),
      options: tQueues("options"),
      cardRequests: tQueues("cardRequests"),
      support: tQueues("support"),
      followUps: tQueues("followUps"),
      dataRequests: tQueues("dataRequests"),
      dataRequestsDue: tQueues("dataRequestsDue"),
    };
    const total = payload.queues.reduce((sum, queue) => sum + queue.count, 0);
    const values = { appName: chrome.appName, count: total };
    const shared = {
      ...chrome,
      headerLabel: t("label"),
      preview: t("preview"),
      reason: t("reason", values),
    };
    return {
      subject: t("subject", values),
      element: (
        <EmailLayout chrome={shared}>
          <ActionRequiredContent chrome={shared} title={t("title")} intro={t("intro")}>
            {payload.queues.map((queue) => {
              const target = ADMIN_QUEUES.find((entry) => entry.key === queue.key);
              const filters = new URLSearchParams(target?.query).toString();
              const href = `${absoluteUrl(locale, target?.path ?? "/admin")}${filters && `?${filters}`}`;
              return (
                <Text
                  key={queue.key}
                  style={{ margin: "8px 0 0", fontSize: "15px", lineHeight: 1.5 }}
                >
                  <a href={href} style={{ color: "inherit", fontWeight: 700 }}>
                    {t("queue", { label: labels[queue.key], count: String(queue.count) })}
                  </a>
                </Text>
              );
            })}
            <EmailAction href={absoluteUrl(locale, "/admin")}>{t("action")}</EmailAction>
          </ActionRequiredContent>
        </EmailLayout>
      ),
    };
  },
});
