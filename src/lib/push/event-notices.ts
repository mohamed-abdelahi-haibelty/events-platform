import "server-only";

import { createTranslator } from "next-intl";
import { and, asc, eq } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";

import { type Locale, PUSH } from "../config";
import { getAppFormatter } from "../i18n/format";
import { formats } from "../i18n/formats";
import { loadMessages } from "../i18n/messages";
import { routing } from "../i18n/routing";
import { enqueueNotifications, type NotificationDraft } from "./enqueue";
import { eventTag, isSameLocalDay } from "./policy";

/**
 * The `push` texts of a locale, with dates and times in the event's time zone. Every
 * notification's words come from here (literal keys, checked against the catalogues).
 */
export async function pushTexts(locale: Locale, timeZone: string) {
  const messages = await loadMessages(locale);
  const t = createTranslator({ locale, messages, formats, timeZone, namespace: "push" });
  const format = getAppFormatter({ locale, timeZone });
  const time = (at: Date) => format.dateTime(at, "eventTime");
  return {
    eventDay: (title: string, startsAt: Date, venue: string | null) => ({
      title: t("eventDayTitle", { title }),
      body:
        venue === null
          ? t("eventDayBodyOnline", { time: time(startsAt) })
          : t("eventDayBody", { time: time(startsAt), venue }),
    }),
    reminder: (title: string, startsAt: Date) => ({
      title: t("reminderTitle", { title, time: time(startsAt) }),
      body: t("reminderBody"),
    }),
    changed: (
      title: string,
      change: { startsAt: Date; previousStartsAt: Date; dates: boolean; venue: string | null },
    ) => {
      const sameDay = isSameLocalDay(change.startsAt, change.previousStartsAt, timeZone);
      // A change below the minute (or none) shows nothing: "19:59 instead of 19:59".
      const moved = !sameDay || time(change.startsAt) !== time(change.previousStartsAt);
      const parts = [
        ...(change.dates && moved
          ? [
              sameDay
                ? t("changedTime", {
                    time: time(change.startsAt),
                    oldTime: time(change.previousStartsAt),
                  })
                : t("changedDate", {
                    date: format.dateTime(change.startsAt, "cardDate"),
                    time: time(change.startsAt),
                  }),
            ]
          : []),
        ...(change.venue === null ? [] : [t("changedVenue", { venue: change.venue })]),
      ];
      return { title: t("changedTitle", { title }), body: parts.join(" ") };
    },
    cancelled: (title: string) => ({
      title: t("cancelledTitle", { title }),
      body: t("cancelledBody"),
    }),
    forYou: (count: number) => ({ title: t("forYouTitle", { count }), body: t("forYouBody") }),
    actions: { card: t("actionCard"), directions: t("actionDirections") },
  };
}
export type PushTexts = Awaited<ReturnType<typeof pushTexts>>;

/** Title in the reader's language, else the event's own, else French, English, Arabic. */
export function titleIn(titles: Map<string, string>, locale: Locale, contentLocale: string) {
  for (const candidate of [locale, contentLocale, "fr", "en", "ar"]) {
    const title = titles.get(candidate);
    if (title) return title;
  }
  return "";
}

/** The event page's localised path, from the routing table (no router runtime needed). */
export const eventPagePath = (locale: Locale, slug: string) =>
  `/${locale}${routing.pathnames["/events/[slug]"][locale].replace("[slug]", encodeURIComponent(slug))}`;

type NoticeEvent = {
  id: string;
  slug: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  contentLocale: string;
  venueName: string | null;
  venueAddress: string | null;
  isOnline: boolean;
};

async function loadNotice(tx: Database | Transaction, eventId: string) {
  const [event] = await tx
    .select({
      id: events.id,
      slug: events.slug,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      contentLocale: events.contentLocale,
      venueName: events.venueName,
      venueAddress: events.venueAddress,
      isOnline: events.isOnline,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return null;
  const [titleRows, recipients] = await Promise.all([
    tx
      .select({ locale: eventTranslations.locale, title: eventTranslations.title })
      .from(eventTranslations)
      .where(eq(eventTranslations.eventId, eventId)),
    tx
      .select({ id: registrations.id, userId: user.id, locale: user.locale })
      .from(registrations)
      .innerJoin(user, eq(user.id, registrations.userId))
      .where(and(eq(registrations.eventId, eventId), eq(registrations.status, "confirmed")))
      .orderBy(asc(registrations.id))
      .limit(PUSH.recipientsPerEvent),
  ]);
  return {
    event,
    titles: new Map(titleRows.map((row) => [row.locale, row.title])),
    recipients,
  };
}

const venueOf = (event: NoticeEvent) => event.venueName ?? event.venueAddress ?? "";

/**
 * A published event's date, time or venue changed (inside the saving transaction): an
 * in-app notification and a push for each confirmed registrant, one per change.
 */
export async function notifyEventChanged(
  tx: Transaction,
  {
    eventId,
    changes,
    previousStartsAt,
    now = new Date(),
  }: {
    eventId: string;
    changes: readonly ("dates" | "venue")[];
    previousStartsAt: Date;
    now?: Date;
  },
): Promise<{ queued: number }> {
  if (changes.length === 0) return { queued: 0 };
  const notice = await loadNotice(tx, eventId);
  if (!notice) return { queued: 0 };
  const { event, titles, recipients } = notice;
  const drafts: NotificationDraft[] = [];
  const texts = new Map<Locale, PushTexts>();
  for (const recipient of recipients) {
    const text = texts.get(recipient.locale) ?? (await pushTexts(recipient.locale, event.timezone));
    texts.set(recipient.locale, text);
    const notice = text.changed(titleIn(titles, recipient.locale, event.contentLocale), {
      startsAt: event.startsAt,
      previousStartsAt,
      dates: changes.includes("dates"),
      venue: changes.includes("venue") && !event.isOnline ? venueOf(event) : null,
    });
    if (!notice.body) continue;
    drafts.push({
      userId: recipient.userId,
      category: "event_changed",
      ...notice,
      url: eventPagePath(recipient.locale, event.slug),
      tag: eventTag(event.id),
      dedupeKey: `event_changed:${recipient.id}:${now.getTime()}`,
      expiresAt: event.endsAt,
    });
  }
  return { queued: (await enqueueNotifications(tx, drafts, now)).created };
}

/**
 * The event was cancelled (inside the cancelling transaction, before registrations are
 * touched): one in-app notification and push per confirmed registrant. A cancellation
 * of an event on the same day is sent even during quiet hours.
 */
export async function notifyEventCancelledPush(
  tx: Transaction,
  eventId: string,
  now: Date = new Date(),
): Promise<{ queued: number }> {
  const notice = await loadNotice(tx, eventId);
  if (!notice) return { queued: 0 };
  const { event, titles, recipients } = notice;
  if (event.endsAt <= now) return { queued: 0 };
  const sameDay = isSameLocalDay(event.startsAt, now, event.timezone);
  const drafts: NotificationDraft[] = [];
  const texts = new Map<Locale, PushTexts>();
  for (const recipient of recipients) {
    const text = texts.get(recipient.locale) ?? (await pushTexts(recipient.locale, event.timezone));
    texts.set(recipient.locale, text);
    drafts.push({
      userId: recipient.userId,
      category: "event_cancelled",
      ...text.cancelled(titleIn(titles, recipient.locale, event.contentLocale)),
      url: eventPagePath(recipient.locale, event.slug),
      tag: eventTag(event.id),
      dedupeKey: `event_cancelled:${recipient.id}`,
      expiresAt: event.endsAt,
      bypassQuietHours: sameDay,
    });
  }
  return { queued: (await enqueueNotifications(tx, drafts, now)).created };
}
