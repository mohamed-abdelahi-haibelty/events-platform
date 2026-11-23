import "server-only";

import { eq } from "drizzle-orm";
import { createTranslator } from "next-intl";

import type { Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { PUSH } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { loadMessages } from "@/lib/i18n/messages";
import { enqueueNotifications } from "@/lib/push/enqueue";
import { titleIn } from "@/lib/push/event-notices";
import { eventTag } from "@/lib/push/policy";

import { crossedCapacityThresholds, type CapacityThreshold } from "./lib/capacity";

export const capacityNoticeColumns = {
  id: events.id,
  capacity: events.capacity,
  registeredCount: events.registeredCount,
  capacity80Notified: events.capacity80Notified,
  capacityFullNotified: events.capacityFullNotified,
};

type CapacityEvent = Pick<typeof events.$inferSelect, keyof typeof capacityNoticeColumns>;

/** Runs under the registration counter's row lock. Flags outlive the notification list. */
export async function enqueueCapacityNotices(tx: Transaction, event: CapacityEvent, now: Date) {
  const notified: CapacityThreshold[] = [];
  if (event.capacity80Notified) notified.push(80);
  if (event.capacityFullNotified) notified.push(100);
  const thresholds = crossedCapacityThresholds(
    event.capacity,
    event.registeredCount - 1,
    event.registeredCount,
    notified,
  );
  if (!thresholds.length) return false;

  const [owner] = await tx
    .select({
      userId: user.id,
      locale: user.locale,
      contentLocale: events.contentLocale,
      endsAt: events.endsAt,
    })
    .from(events)
    .innerJoin(organizers, eq(events.organizerId, organizers.id))
    .innerJoin(user, eq(user.id, organizers.ownerUserId))
    .where(eq(events.id, event.id))
    .limit(1);
  if (!owner) return false;
  const translations = await tx
    .select({ locale: eventTranslations.locale, title: eventTranslations.title })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, event.id))
    .limit(3);
  const title = titleIn(
    new Map(translations.map((row) => [row.locale, row.title])),
    owner.locale,
    owner.contentLocale,
  );
  const format = getAppFormatter({ locale: owner.locale });
  const t = createTranslator({
    locale: owner.locale,
    messages: await loadMessages(owner.locale),
    namespace: "push.capacity",
  });
  await tx
    .update(events)
    .set({
      capacity80Notified: event.capacity80Notified || thresholds.includes(80),
      capacityFullNotified: event.capacityFullNotified || thresholds.includes(100),
    })
    .where(eq(events.id, event.id));
  const result = await enqueueNotifications(
    tx,
    thresholds.map((threshold) => ({
      userId: owner.userId,
      category: "org_capacity",
      title: threshold === 80 ? t("almostFull") : t("full"),
      body: t("body", {
        title,
        count: format.number(event.registeredCount),
        capacity: format.number(event.capacity ?? 0),
      }),
      url: `/${owner.locale}/organizer/events/${event.id}/overview`,
      tag: eventTag(event.id),
      dedupeKey: `org_capacity:${event.id}:${threshold}`,
      expiresAt: new Date(Math.min(owner.endsAt.getTime(), now.getTime() + PUSH.ttlSeconds * 1000)),
    })),
  );
  return result.queued > 0;
}
