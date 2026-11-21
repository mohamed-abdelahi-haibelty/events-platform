import "server-only";

import { randomBytes } from "node:crypto";

import { and, asc, count, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { v7 } from "uuid";

import type { Database } from "@/db";
import { user } from "@/db/schema/auth";
import { emailOutbox } from "@/db/schema/email";
import { events, eventTranslations } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { cities } from "@/db/schema/taxonomy";
import { cardPath, nameColumns, nameOf } from "@/features/cards/queries";
import { mapsUrl } from "@/features/events/lib/maps-url";
import { EMAIL_PRIORITY, type Locale, REMINDERS } from "@/lib/config";
import { reminderKey } from "@/lib/email/reminder-cleanup";
import { reminderPayloadSchema } from "@/lib/email/templates/reminder";
import { publicEnv, serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

import { dueReminders, type ReminderKind } from "./lib/reminders";
import { signOptOutToken } from "./lib/reminder-opt-out";

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReminderRunSummary = {
  /** Published events starting soon that the run looked at. */
  events: number;
  enqueued: number;
  /** Confirmed registrants of due events who turned reminders off. */
  skipped: number;
  /** Queued reminders removed because they no longer apply (see `sweepStaleReminders`). */
  dropped: number;
  batches: number;
};

export function optOutSecret(): string {
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is required for reminder links");
  return secret;
}

/** The "turn off reminders" link: signed, one use, valid `REMINDERS.optOutLinkDays`. */
export function optOutUrl(userId: string, locale: Locale, now: Date): string {
  const token = signOptOutToken(
    {
      userId,
      locale,
      nonce: randomBytes(12).toString("base64url"),
      expiresAt: new Date(now.getTime() + REMINDERS.optOutLinkDays * DAY_MS),
    },
    optOutSecret(),
  );
  const url = new URL("/api/reminders/off", publicEnv.NEXT_PUBLIC_APP_URL);
  url.searchParams.set("token", token);
  return url.href;
}

/**
 * Removes queued reminders that no longer apply: registration cancelled, event no longer
 * published or already started (a backlog must not remind after the start), or the user
 * turned reminders off. The cancelling paths remove theirs at once; this is the backstop.
 * A scalar lookup uses the registration's primary key for each queued reminder, avoiding
 * an anti-join plan whose cost depends on statistics for the whole registration table.
 */
async function sweepStaleReminders(db: Database, now: Date): Promise<number> {
  const deleted = await db
    .delete(emailOutbox)
    .where(
      and(
        eq(emailOutbox.template, "reminder"),
        eq(emailOutbox.status, "queued"),
        sql`(select true from ${registrations}
          inner join ${events} on ${events.id} = ${registrations.eventId}
          inner join ${user} on ${user.id} = ${registrations.userId}
          where ${registrations.id} = (case when ${emailOutbox.template} = 'reminder'
            then split_part(${emailOutbox.dedupeKey}, ':', 3)::uuid end)
            and ${registrations.status} = 'confirmed' and ${events.status} = 'published'
            and ${events.startsAt} > ${now} and ${user.remindersEnabled}) is not true`,
      ),
    )
    .returning({ id: emailOutbox.id });
  return deleted.length;
}

type Candidate = Awaited<ReturnType<typeof listCandidates>>[number];

/** Published events starting within the look-ahead (D-3 in any time zone), bounded. */
function listCandidates(db: Database, now: Date) {
  return db
    .select({
      id: events.id,
      status: events.status,
      slug: events.slug,
      startsAt: events.startsAt,
      timeZone: events.timezone,
      contentLocale: events.contentLocale,
      isOnline: events.isOnline,
      venueName: events.venueName,
      venueAddress: events.venueAddress,
      latitude: events.latitude,
      longitude: events.longitude,
      city: nameColumns(cities),
    })
    .from(events)
    .leftJoin(cities, eq(cities.id, events.cityId))
    .where(
      and(
        eq(events.status, "published"),
        gt(events.startsAt, now),
        lt(events.startsAt, new Date(now.getTime() + REMINDERS.lookaheadDays * DAY_MS)),
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(REMINDERS.eventsPerRun);
}

/** Title in the reader's language, else the event's own, else French, English, Arabic. */
function titleFor(titles: Map<string, string>, locale: Locale, contentLocale: string) {
  for (const candidate of [locale, contentLocale, "fr", "en", "ar"]) {
    const title = titles.get(candidate);
    if (title) return title;
  }
  return null;
}

function payloadFor(event: Candidate, kind: ReminderKind, locale: Locale, title: string) {
  const origin = publicEnv.NEXT_PUBLIC_APP_URL;
  const city = nameOf(event.city, locale);
  const venue = event.isOnline ? null : [event.venueName, city].filter(Boolean).join(", ") || null;
  return {
    kind,
    eventTitle: title,
    startsAt: event.startsAt.toISOString(),
    timeZone: event.timeZone,
    venue,
    isOnline: event.isOnline,
    mapUrl: event.isOnline ? null : mapsUrl(event, city),
    calendarUrl: new URL(
      `/api/events/${encodeURIComponent(event.slug)}/ics?locale=${locale}`,
      origin,
    ).href,
  };
}

/**
 * The daily reminder step. For each published event with a reminder due (see
 * `dueReminders`), queues `reminder` for every confirmed registrant with an account and
 * reminders on, at low priority, one per kind and registration (dedupe key). Reads
 * registrations in keyset batches of `batchSize`, at most `maxRows` per run; rows
 * already queued are skipped by the query, so a later run continues where this one
 * stopped and re-running the same day queues nothing new.
 */
export async function enqueueReminders(
  db: Database,
  {
    now,
    batchSize = REMINDERS.batchSize,
    maxRows = REMINDERS.maxPerRun,
  }: { now: Date; batchSize?: number; maxRows?: number },
): Promise<ReminderRunSummary> {
  const started = Date.now();
  const summary: ReminderRunSummary = {
    events: 0,
    enqueued: 0,
    skipped: 0,
    dropped: await sweepStaleReminders(db, now),
    batches: 0,
  };
  const candidates = await listCandidates(db, now);
  summary.events = candidates.length;
  const due = candidates.flatMap((event) =>
    dueReminders(event, now).map((kind) => ({ event, kind })),
  );
  const titleRows = due.length
    ? await db
        .select({
          eventId: eventTranslations.eventId,
          locale: eventTranslations.locale,
          title: eventTranslations.title,
        })
        .from(eventTranslations)
        .where(
          inArray(
            eventTranslations.eventId,
            due.map(({ event }) => event.id),
          ),
        )
    : [];
  const titles = new Map<string, Map<string, string>>();
  for (const row of titleRows) {
    titles.set(row.eventId, (titles.get(row.eventId) ?? new Map()).set(row.locale, row.title));
  }

  let scanned = 0;
  for (const { event, kind } of due) {
    const [optedOut] = await db
      .select({ total: count() })
      .from(registrations)
      .innerJoin(user, eq(user.id, registrations.userId))
      .where(
        and(
          eq(registrations.eventId, event.id),
          eq(registrations.status, "confirmed"),
          eq(user.remindersEnabled, false),
        ),
      );
    summary.skipped += optedOut?.total ?? 0;

    let cursor: string | null = null;
    while (scanned < maxRows) {
      const limit = Math.min(batchSize, maxRows - scanned);
      const rows = await db
        .select({
          id: registrations.id,
          cardToken: registrations.cardToken,
          userId: user.id,
          email: user.email,
          locale: user.locale,
        })
        .from(registrations)
        // Walk-ins without an account have no user, hence no email: not reminded.
        .innerJoin(user, eq(user.id, registrations.userId))
        .where(
          and(
            eq(registrations.eventId, event.id),
            eq(registrations.status, "confirmed"),
            eq(user.remindersEnabled, true),
            cursor ? gt(registrations.id, cursor) : undefined,
            sql`not exists (select 1 from ${emailOutbox}
              where ${emailOutbox.dedupeKey} = ${`reminder:${kind}:`} || ${registrations.id}::text)`,
          ),
        )
        .orderBy(asc(registrations.id))
        .limit(limit);
      summary.batches += 1;
      scanned += rows.length;
      if (rows.length > 0) {
        const inserted = await db
          .insert(emailOutbox)
          .values(
            rows.map((row) => {
              const title = titleFor(
                titles.get(event.id) ?? new Map(),
                row.locale,
                event.contentLocale,
              );
              if (!title) throw new Error("Published event without a title");
              return {
                id: v7(),
                toAddress: row.email,
                template: "reminder",
                payload: reminderPayloadSchema.parse({
                  ...payloadFor(event, kind, row.locale, title),
                  cardUrl: new URL(
                    cardPath(row.locale, row.cardToken),
                    publicEnv.NEXT_PUBLIC_APP_URL,
                  ).href,
                  turnOffUrl: optOutUrl(row.userId, row.locale, now),
                }),
                locale: row.locale,
                priority: EMAIL_PRIORITY.reminder,
                dedupeKey: reminderKey(kind, row.id),
                sendAfter: now,
              };
            }),
          )
          .onConflictDoNothing({ target: emailOutbox.dedupeKey })
          .returning({ id: emailOutbox.id });
        summary.enqueued += inserted.length;
      }
      const last = rows.at(-1);
      if (rows.length < limit || !last) break;
      cursor = last.id;
    }
  }
  logger.info("reminders_enqueued", {
    events: summary.events,
    enqueued: summary.enqueued,
    skipped: summary.skipped,
    dropped: summary.dropped,
    durationMs: Date.now() - started,
  });
  return summary;
}
