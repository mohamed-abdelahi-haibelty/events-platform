import "server-only";

import { createTranslator } from "next-intl";

import { PUSH, type Locale } from "../config";
import { getAppFormatter } from "../i18n/format";
import { loadMessages } from "../i18n/messages";
import type { NotificationDraft } from "../push/enqueue";
import type { AdminQueueCount } from "./queues";

export async function adminQueueDraft(
  admin: { id: string; locale: Locale },
  queues: readonly AdminQueueCount[],
  waiting: number,
  day: string,
  now: Date,
): Promise<NotificationDraft> {
  const { locale } = admin;
  const t = createTranslator({
    locale,
    messages: await loadMessages(locale),
    namespace: "push.adminQueue",
  });
  const format = getAppFormatter({ locale });
  const labels = {
    organizers: t("organizers"),
    moderation: t("moderation"),
    claims: t("claims"),
    options: t("options"),
    cardRequests: t("cardRequests"),
    support: t("support"),
    followUps: t("followUps"),
    dataRequests: t("dataRequests"),
    dataRequestsDue: t("dataRequestsDue"),
  };
  return {
    userId: admin.id,
    category: "admin_queue",
    title: t("title", { total: format.number(waiting), count: waiting }),
    body: format.list(queues.map(({ count, key }) => `${format.number(count)} ${labels[key]}`)),
    url: `/${locale}/admin`,
    tag: "admin-queue",
    dedupeKey: `admin_queue:${day}`,
    expiresAt: new Date(now.getTime() + PUSH.ttlSeconds * 1000),
  };
}
