import "server-only";

import { and, asc, desc, eq, type SQL, sql } from "drizzle-orm";

import type { Database } from "@/db";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { cities } from "@/db/schema/taxonomy";
import { nameColumns, nameOf, titleIn, titleLocaleIn } from "@/features/cards/queries";
import { requireUser } from "@/lib/authz";
import { MY_EVENTS, type Locale } from "@/lib/config";
import { cardTokenSchema } from "./schemas";
import { type KeysetCursor } from "@/lib/keyset-cursor";

import type { MyEventsScope } from "./lib/my-events";

/**
 * The end of the event's last day in its own time zone, in SQL (`lastDayEnd` in
 * cards/lib/card-view.ts): the next local midnight after `ends_at`, or `ends_at` itself
 * when it is exactly midnight. Upcoming means `now` is before it.
 */
const lastDayEnd = sql`((date_trunc('day', (${events.endsAt} - interval '1 microsecond') at time zone ${events.timezone}) + interval '1 day') at time zone ${events.timezone})`;

/** Postgres keeps microseconds; the cursor must too, or rows sharing a millisecond repeat. */
const startsAtText = sql<string>`to_char(${events.startsAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/**
 * The person's own registrations, the newest per event only: re-registering after a
 * cancellation lists the event once, with its current card.
 */
function newestOwn(userId: string): SQL | undefined {
  return and(
    eq(registrations.userId, userId),
    // `newer` shadows the outer row; the bare columns below belong to the outer query.
    sql`not exists (select 1 from ${registrations} as newer
      where newer.user_id = ${registrations.userId} and newer.event_id = ${registrations.eventId}
      and (newer.created_at, newer.id) > (${registrations.createdAt}, ${registrations.id}))`,
  );
}

function inScope(scope: MyEventsScope, now: Date): SQL {
  const at = sql`${now.toISOString()}::timestamptz`;
  return scope === "upcoming" ? sql`${at} < ${lastDayEnd}` : sql`${at} >= ${lastDayEnd}`;
}

export type MyRegistration = {
  registrationId: string;
  cardToken: string;
  status: "confirmed" | "cancelled";
  /** Event days this registration was checked in on, and the event's number of days. */
  daysPresent: number;
  dayCount: number;
  event: {
    slug: string;
    status: "draft" | "submitted" | "rejected" | "published" | "cancelled" | "archived";
    title: string;
    /** Missing on cards saved on the device by an older version. */
    titleLocale?: Locale;
    startsAt: Date;
    endsAt: Date;
    timeZone: string;
    city: string | null;
    venueName: string | null;
    isOnline: boolean;
    /** The organizer's public page; null for an event added by the platform. */
    organizer: { name: string; slug: string } | null;
    coverPublicId: string | null;
    qrEnabled: boolean;
  };
};

/** Days checked in (live check-ins) and the event's days, for the attendance status. */
const attendanceColumns = {
  daysPresent: sql<number>`(select count(*)::int from "check_ins" c
    where c."registration_id" = "registrations"."id" and c."removed_at" is null)`,
  dayCount: sql<number>`(select count(*)::int from "event_days" d
    where d."event_id" = "events"."id")`,
};

export type MyRegistrationsPage = { items: MyRegistration[]; nextCursor: KeysetCursor | null };

/**
 * One page of the person's registrations: upcoming soonest first, past latest first,
 * keyset on (event start, registration id). The ones they cancelled are a list of their
 * own (`status`), so they never sit among the events to attend. One query with joins; private, never
 * cached (callers authorize first and pass the signed-in user's id).
 */
export async function listMyRegistrations(
  db: Database,
  {
    userId,
    scope,
    status = "confirmed",
    cursor,
    locale,
    now,
    limit = MY_EVENTS.pageSize,
  }: {
    userId: string;
    scope: MyEventsScope;
    status?: "confirmed" | "cancelled";
    cursor: KeysetCursor | null;
    locale: Locale;
    now: Date;
    limit?: number;
  },
): Promise<MyRegistrationsPage> {
  const ascending = scope === "upcoming";
  const position = cursor
    ? sql`(${events.startsAt}, ${registrations.id}) ${ascending ? sql`>` : sql`<`} (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
    : undefined;
  const rows = await db
    .select({
      registrationId: registrations.id,
      cardToken: registrations.cardToken,
      status: registrations.status,
      slug: events.slug,
      eventStatus: events.status,
      title: titleIn(locale),
      titleLocale: titleLocaleIn(locale),
      startsAt: events.startsAt,
      cursorAt: startsAtText,
      endsAt: events.endsAt,
      timeZone: events.timezone,
      coverPublicId: events.coverPublicId,
      qrEnabled: events.qrEnabled,
      city: nameColumns(cities),
      venueName: events.venueName,
      isOnline: events.isOnline,
      organizer: { name: organizers.name, slug: organizers.slug },
      ...attendanceColumns,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .leftJoin(cities, eq(cities.id, events.cityId))
    .leftJoin(
      organizers,
      and(eq(organizers.id, events.organizerId), eq(organizers.status, "approved")),
    )
    .where(and(newestOwn(userId), eq(registrations.status, status), inScope(scope, now), position))
    .orderBy(
      ...(ascending
        ? [asc(events.startsAt), asc(registrations.id)]
        : [desc(events.startsAt), desc(registrations.id)]),
    )
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      registrationId: row.registrationId,
      cardToken: row.cardToken,
      status: row.status,
      daysPresent: row.daysPresent,
      dayCount: row.dayCount,
      event: {
        slug: row.slug,
        status: row.eventStatus,
        title: row.title,
        titleLocale: row.titleLocale,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        timeZone: row.timeZone,
        city: nameOf(row.city, locale),
        venueName: row.venueName,
        isOnline: row.isOnline,
        organizer: row.organizer,
        coverPublicId: row.coverPublicId,
        qrEnabled: row.qrEnabled,
      },
    })),
    nextCursor: rows.length > limit && last ? { at: last.cursorAt, id: last.registrationId } : null,
  };
}

/** How many events each tab counts (those not cancelled by the person), in one query. */
export async function countMyRegistrations(
  db: Database,
  { userId, now }: { userId: string; now: Date },
): Promise<Record<MyEventsScope, number>> {
  const [row] = await db
    .select({
      upcoming: sql<number>`(count(*) filter (where ${inScope("upcoming", now)}))::int`,
      past: sql<number>`(count(*) filter (where ${inScope("past", now)}))::int`,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(and(newestOwn(userId), eq(registrations.status, "confirmed")));
  return { upcoming: row?.upcoming ?? 0, past: row?.past ?? 0 };
}

/**
 * The signed-in person's "My events" page data: one page of the tab, both tab counts and
 * the tab's cancelled registrations. Authorized on every call; the clock is read after the session.
 */
export async function getMyEvents({
  scope,
  cursor,
  locale,
}: {
  scope: MyEventsScope;
  cursor: KeysetCursor | null;
  locale: Locale;
}) {
  const actor = await requireUser();
  if (!actor.ok) return null;
  const now = new Date();
  const { db } = await import("@/db");
  const { userId } = actor.value;
  const [page, counts, cancelled] = await Promise.all([
    listMyRegistrations(db, { userId, scope, cursor, locale, now }),
    countMyRegistrations(db, { userId, now }),
    listMyRegistrations(db, {
      userId,
      scope,
      status: "cancelled",
      cursor: null,
      locale,
      now,
      limit: MY_EVENTS.cancelledMax,
    }),
  ]);
  return { ...page, counts, cancelled: cancelled.items, now };
}

/**
 * The signed-in person's own registration behind a card token (the email's cancel
 * link). Someone else's token, or a malformed one, is `null`: the page is not found.
 */
export async function getMyRegistrationByCard(cardToken: string, locale: Locale) {
  if (!cardTokenSchema.safeParse(cardToken).success) return null;
  const actor = await requireUser();
  if (!actor.ok) return null;
  const now = new Date();
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      registrationId: registrations.id,
      cardToken: registrations.cardToken,
      status: registrations.status,
      slug: events.slug,
      eventStatus: events.status,
      title: titleIn(locale),
      titleLocale: titleLocaleIn(locale),
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timeZone: events.timezone,
      coverPublicId: events.coverPublicId,
      qrEnabled: events.qrEnabled,
      city: nameColumns(cities),
      venueName: events.venueName,
      isOnline: events.isOnline,
      organizer: { name: organizers.name, slug: organizers.slug },
      ...attendanceColumns,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .leftJoin(cities, eq(cities.id, events.cityId))
    .leftJoin(
      organizers,
      and(eq(organizers.id, events.organizerId), eq(organizers.status, "approved")),
    )
    .where(
      and(eq(registrations.cardToken, cardToken), eq(registrations.userId, actor.value.userId)),
    )
    .limit(1);
  if (!row) return null;
  const item: MyRegistration = {
    registrationId: row.registrationId,
    cardToken: row.cardToken,
    status: row.status,
    daysPresent: row.daysPresent,
    dayCount: row.dayCount,
    event: {
      slug: row.slug,
      status: row.eventStatus,
      title: row.title,
      titleLocale: row.titleLocale,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      timeZone: row.timeZone,
      city: nameOf(row.city, locale),
      venueName: row.venueName,
      isOnline: row.isOnline,
      organizer: row.organizer,
      coverPublicId: row.coverPublicId,
      qrEnabled: row.qrEnabled,
    },
  };
  return { item, now };
}
