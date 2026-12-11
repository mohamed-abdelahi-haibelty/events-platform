import "server-only";

import { and, asc, desc, eq, sql, type SQL } from "drizzle-orm";

import type { Database } from "@/db";
import { checkInDuplicates } from "@/db/schema/checkins";
import { eventDays, events, eventTranslations } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { cities } from "@/db/schema/taxonomy";
import { nameColumns, nameOf } from "@/features/cards/queries";
import { listQuestions } from "@/features/events/questions";
import { requireEventAccess } from "@/lib/authz";
import type { CheckInMethod } from "@/features/checkin/lib/decide";
import { REGISTRANTS, type Locale } from "@/lib/config";
import type { KeysetCursor } from "@/lib/keyset-cursor";
import { loadReportView } from "@/features/reports/queries";

import {
  buildRegistrantColumns,
  isListLive,
  type RegistrantFilters,
  type RegistrantRow,
} from "./lib/registrants";

/*
 * The organizer's view of registrations. Every read here projects the consented
 * snapshot (`shared_profile`), the answers, status and dates: the `user` table is never
 * joined, so a profile field the event did not ask for cannot appear, and later
 * profile edits never change what the organizer sees.
 */

/** Postgres keeps microseconds; the cursor must too, or rows sharing a millisecond repeat. */
const createdAtText = sql<string>`to_char(${registrations.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** The same expression as `registrations_search_idx`, so the trigram index serves it. */
export const searchText = sql`lower(coalesce(${registrations.sharedProfile} ->> 'first_name', '') || ' ' || coalesce(${registrations.sharedProfile} ->> 'last_name', '') || ' ' || coalesce(${registrations.sharedProfile} ->> 'phone', ''))`;

/** A phone typed with spaces or dashes matches the stored international form. */
export function searchTerm(q: string): string {
  const term = /^[+\d\s().-]+$/.test(q) ? q.replace(/[\s().-]/g, "") : q;
  return `%${term.toLowerCase().replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function filterConditions(eventId: string, filters: RegistrantFilters, timeZone: string): SQL[] {
  const localDay = sql`(${registrations.createdAt} at time zone ${timeZone})::date`;
  return [
    eq(registrations.eventId, eventId),
    ...(filters.status ? [eq(registrations.status, filters.status)] : []),
    ...(filters.source ? [eq(registrations.source, filters.source)] : []),
    ...(filters.from ? [sql`${localDay} >= ${filters.from}::date`] : []),
    ...(filters.to ? [sql`${localDay} <= ${filters.to}::date`] : []),
    // A single choice is a string, a multiple choice an array: containment matches both.
    ...(filters.question && filters.option
      ? [
          sql`${registrations.answers} -> ${filters.question}::text @> to_jsonb(${filters.option}::text)`,
        ]
      : []),
    ...(filters.q ? [sql`${searchText} like ${searchTerm(filters.q)}`] : []),
  ];
}

const projection = {
  id: registrations.id,
  status: registrations.status,
  source: registrations.source,
  sharedProfile: registrations.sharedProfile,
  answers: registrations.answers,
  createdAt: registrations.createdAt,
  cursorAt: createdAtText,
  cancelledAt: registrations.cancelledAt,
  consentedAt: registrations.consentedAt,
  consentPolicyVersion: registrations.consentPolicyVersion,
  city: nameColumns(cities),
  checkIns: sql<{ dayDate: string; at: string; method: CheckInMethod }[]>`coalesce((
    select jsonb_agg(jsonb_build_object('dayDate', d."day_date", 'at', c."checked_in_at", 'method', c."method") order by d."day_date")
    from "check_ins" c inner join "event_days" d on d."id" = c."event_day_id"
    where c."registration_id" = "registrations"."id" and c."removed_at" is null), '[]'::jsonb)`,
};

type Query = {
  eventId: string;
  filters: RegistrantFilters;
  /** The event's time zone: the date filters are calendar days there. */
  timeZone: string;
  locale: Locale;
  includeScanDuplicates?: boolean;
};

async function selectRows(
  db: Database,
  query: Query,
  {
    cursor,
    limit,
    order,
  }: { cursor: KeysetCursor | null; limit: number; order: "newest" | "oldest" },
) {
  const newest = order === "newest";
  const position = cursor
    ? sql`(${registrations.createdAt}, ${registrations.id}) ${newest ? sql`<` : sql`>`} (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
    : undefined;
  const rows = await db
    .select({
      ...projection,
      duplicateScans: query.includeScanDuplicates
        ? sql<number>`(select count(*)::int from ${checkInDuplicates}
          where ${checkInDuplicates.registrationId} = registrations.id)`
        : sql<number>`0`,
    })
    .from(registrations)
    .leftJoin(cities, sql`${cities.id}::text = ${registrations.sharedProfile} ->> 'city'`)
    .where(and(...filterConditions(query.eventId, query.filters, query.timeZone), position))
    .orderBy(
      ...(newest
        ? [desc(registrations.createdAt), desc(registrations.id)]
        : [asc(registrations.createdAt), asc(registrations.id)]),
    )
    .limit(limit);
  return rows.map(({ city, cursorAt, checkIns, ...row }) => ({
    row: {
      ...row,
      cityName: nameOf(city, query.locale),
      checkIns: checkIns.map((checkIn) => ({ ...checkIn, at: new Date(checkIn.at) })),
    } satisfies RegistrantRow,
    cursor: { at: cursorAt, id: row.id },
  }));
}

export type RegistrantOrder = "newest" | "oldest";

export type RegistrantPage = {
  rows: RegistrantRow[];
  /** The position after the page's last row, when more rows follow. */
  nextCursor: KeysetCursor | null;
  /** The position of the page's first row, when rows come before it. */
  previousCursor: KeysetCursor | null;
};

/**
 * One page of an event's registrants, newest first unless `order` says otherwise
 * (keyset on registration time, id). `cursor` reads the page after a position; `before`
 * reads the page ending just before one, by scanning the other way and reversing.
 */
export async function listRegistrants(
  db: Database,
  query: Query & {
    cursor: KeysetCursor | null;
    before?: KeysetCursor | null;
    order?: RegistrantOrder;
    limit?: number;
  },
): Promise<RegistrantPage> {
  const limit = query.limit ?? REGISTRANTS.pageSize;
  const order = query.order ?? "newest";
  if (query.before) {
    const found = await selectRows(db, query, {
      cursor: query.before,
      limit: limit + 1,
      order: order === "newest" ? "oldest" : "newest",
    });
    const page = found.slice(0, limit).reverse();
    return {
      rows: page.map((entry) => entry.row),
      nextCursor: page.at(-1)?.cursor ?? null,
      previousCursor: found.length > limit ? (page[0]?.cursor ?? null) : null,
    };
  }
  const found = await selectRows(db, query, { cursor: query.cursor, limit: limit + 1, order });
  const page = found.slice(0, limit);
  return {
    rows: page.map((entry) => entry.row),
    nextCursor: found.length > limit ? (page.at(-1)?.cursor ?? null) : null,
    previousCursor: query.cursor ? (page[0]?.cursor ?? null) : null,
  };
}

/** How many registrants the filters match (the export's row count). */
export async function countRegistrants(db: Database, query: Omit<Query, "locale">) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(registrations)
    .where(and(...filterConditions(query.eventId, query.filters, query.timeZone)));
  return row?.count ?? 0;
}

/**
 * The matching registrants in registration order, a bounded chunk per round trip, at
 * most `max` rows: an export never holds the whole list and never runs unbounded.
 */
export async function* registrantChunks(
  db: Database,
  query: Query & { max: number; chunkSize?: number },
): AsyncGenerator<RegistrantRow[]> {
  const chunkSize = query.chunkSize ?? REGISTRANTS.exportChunkSize;
  let cursor: KeysetCursor | null = null;
  let left = query.max;
  while (left > 0) {
    const found = await selectRows(db, query, {
      cursor,
      limit: Math.min(chunkSize, left),
      order: "oldest",
    });
    if (!found.length) return;
    left -= found.length;
    cursor = found.at(-1)?.cursor ?? null;
    yield found.map((entry) => entry.row);
    if (found.length < chunkSize) return;
  }
}

export type RegistrantSummary = {
  confirmed: number;
  cancelled: number;
  /** Confirmed registrants checked in on at least one day (removed check-ins aside). */
  present: number;
  /** Places left, or null when the event has no capacity. */
  remaining: number | null;
};

/** The list's summary: confirmed, cancelled, present and places left, in one aggregate. */
export async function getRegistrantSummary(
  db: Database,
  eventId: string,
  capacity: number | null,
): Promise<RegistrantSummary> {
  const [row] = await db
    .select({
      confirmed: sql<number>`(count(*) filter (where ${registrations.status} = 'confirmed'))::int`,
      cancelled: sql<number>`(count(*) filter (where ${registrations.status} = 'cancelled'))::int`,
      present: sql<number>`(count(*) filter (where ${registrations.status} = 'confirmed' and exists (
        select 1 from "check_ins" c
        where c."registration_id" = "registrations"."id" and c."removed_at" is null)))::int`,
    })
    .from(registrations)
    .where(eq(registrations.eventId, eventId));
  const confirmed = row?.confirmed ?? 0;
  return {
    confirmed,
    cancelled: row?.cancelled ?? 0,
    present: row?.present ?? 0,
    remaining: capacity === null ? null : Math.max(capacity - confirmed, 0),
  };
}

/** Questions some registrant answered (archived ones keep their column while answered). */
export async function answeredQuestionIds(db: Database, eventId: string): Promise<Set<string>> {
  const rows = await db.execute<{ key: string }>(
    sql`select distinct jsonb_object_keys(${registrations.answers}) as key
      from ${registrations} where ${registrations.eventId} = ${eventId}`,
  );
  return new Set(rows.rows.map((row) => row.key));
}

/**
 * The event title in `locale`, else French, English, Arabic. A single-table select does
 * not qualify its columns, so the subquery names the outer event explicitly.
 */
export function eventTitle(locale: Locale) {
  return sql<string>`(select ${eventTranslations.title} from ${eventTranslations}
    where ${eventTranslations.eventId} = "events"."id"
    order by case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 when 'en' then 2 else 3 end
    limit 1)`;
}

/** What the registrant screens show of the event itself. */
export async function getRegistrantEvent(db: Database, eventId: string, locale: Locale) {
  const [event] = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: eventTitle(locale),
      status: events.status,
      contentLocale: events.contentLocale,
      timeZone: events.timezone,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      capacity: events.capacity,
      registrationOpensAt: events.registrationOpensAt,
      publishedAt: events.publishedAt,
      qrEnabled: events.qrEnabled,
      dayCount: sql<number>`(select count(*)::int from "event_days" where "event_days"."event_id" = "events"."id")`,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  return event ?? null;
}
export type RegistrantEvent = NonNullable<Awaited<ReturnType<typeof getRegistrantEvent>>>;

/** The event's list columns: its profile fields and questions, archived ones while answered. */
export async function getRegistrantColumns(db: Database, eventId: string) {
  const [questions, answered] = await Promise.all([
    listQuestions(db, eventId),
    answeredQuestionIds(db, eventId),
  ]);
  return buildRegistrantColumns(questions, answered);
}

/**
 * Authorizes the organizer of an event for its registrants: `manage` access to an
 * event that belongs to an organizer. The platform's own added events have no
 * registrant owner, so an administrator gets nothing here (no bulk access).
 */
export async function authorizeRegistrants(eventId: string) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok || access.value.organizerId === null) return null;
  return access.value;
}

/**
 * The registrant list page: event, summary, columns, one page of rows and how many
 * match. Authorized on every call; the clock is read after the session.
 */
export async function getRegistrantsView({
  eventId,
  filters,
  cursor,
  before = null,
  order = "newest",
  locale,
}: {
  eventId: string;
  filters: RegistrantFilters;
  cursor: KeysetCursor | null;
  before?: KeysetCursor | null;
  order?: RegistrantOrder;
  locale: Locale;
}) {
  const access = await authorizeRegistrants(eventId);
  if (!access) return null;
  const now = new Date();
  const { db } = await import("@/db");
  const event = await getRegistrantEvent(db, eventId, locale);
  if (!event) return null;
  const query = { eventId, filters, timeZone: event.timeZone, locale };
  const [summary, columns, page, matching] = await Promise.all([
    getRegistrantSummary(db, eventId, event.capacity),
    getRegistrantColumns(db, eventId),
    listRegistrants(db, { ...query, cursor, before, order }),
    countRegistrants(db, query),
  ]);
  return { event, summary, columns, page, matching, now, live: isListLive(event, now) };
}

/** Duplicate attempts are reported separately from attendance. */
export async function countScanDuplicates(db: Database, eventId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(checkInDuplicates)
    .innerJoin(eventDays, eq(eventDays.id, checkInDuplicates.eventDayId))
    .where(eq(eventDays.eventId, eventId));
  return row?.count ?? 0;
}

/** The event's dashboard: the event and its key numbers. Authorized like the list. */
export async function getEventOverview(eventId: string, locale: Locale) {
  const access = await authorizeRegistrants(eventId);
  if (!access) return null;
  const now = new Date();
  const { db } = await import("@/db");
  const event = await getRegistrantEvent(db, eventId, locale);
  if (!event) return null;
  const [summary, duplicateScans, reportView, latest] = await Promise.all([
    getRegistrantSummary(db, eventId, event.capacity),
    countScanDuplicates(db, eventId),
    // The report's cached aggregates (days, ages): counts only, no person.
    loadReportView(eventId, locale),
    listRegistrants(db, {
      eventId,
      filters: { status: "confirmed" },
      timeZone: event.timeZone,
      locale,
      cursor: null,
      limit: REGISTRANTS.overviewRecentRows,
    }),
  ]);
  // Only what the participants agreed to share: their name and, when shared, the phone.
  const recent = latest.rows.map((row) => ({
    id: row.id,
    firstName: row.sharedProfile.first_name,
    lastName: row.sharedProfile.last_name,
    phone: row.sharedProfile.phone ?? null,
    createdAt: row.createdAt,
  }));
  return { event, summary, duplicateScans, now, report: reportView?.report ?? null, recent };
}
