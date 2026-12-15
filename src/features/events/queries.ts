import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  isNotNull,
  lt,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { events, eventDays, eventTranslations } from "@/db/schema/events";
import { requireEventAccess, requireOrganizerAccess } from "@/lib/authz";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { cities } from "@/db/schema/taxonomy";
import {
  eventCountTag,
  eventSlugTag,
  eventsListTag,
  eventTag,
  organizerTag,
  taxonomyTag,
} from "@/lib/cache/tags";
import { EVENTS, TAXONOMY, type Locale } from "@/lib/config";
import { z } from "zod";
import { AppError } from "@/lib/errors/app-error";
import type { CalendarCursor, ListQuery } from "./lib/calendar-filters";
import { FOLD_FROM, FOLD_TO, searchPatterns } from "./lib/search-text";
import { listQuestions } from "./questions";

const DAY_MS = 86_400_000;

/** Postgres keeps microseconds; the cursor must too, or rows sharing a millisecond repeat. */
const startsAtText = sql<string>`to_char(${events.startsAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** "after": strictly past the cursor in list order; "through": up to and including it. */
type CursorSide = "after" | "through";

/** What a search looks through, folded the way `foldSearchText` folds the typed words. */
function searchedText() {
  const fold = (value: SQL) => sql`translate(lower(${value}), ${FOLD_FROM}, ${FOLD_TO})`;
  const translated = sql`(select string_agg(concat_ws(' ', ${eventTranslations.title}, ${eventTranslations.summary}), ' ') from ${eventTranslations} where ${eventTranslations.eventId} = ${events.id})`;
  const organizer = sql`(select ${organizers.name} from ${organizers} where ${organizers.id} = ${events.organizerId})`;
  const city = sql`(select concat_ws(' ', ${cities.nameFr}, ${cities.nameAr}, ${cities.nameEn}) from ${cities} where ${cities.id} = ${events.cityId})`;
  return fold(
    sql`concat_ws(' ', ${translated}, ${events.venueName}, ${events.organizerName}, ${organizer}, ${city})`,
  );
}

function listConditions(
  query: ListQuery,
  cursor: CalendarCursor | null,
  side: CursorSide,
): SQL | undefined {
  const conditions: (SQL | undefined)[] = [
    eq(events.status, "published"),
    query.past ? lt(events.endsAt, sql`now()`) : gte(events.endsAt, sql`now()`),
    query.domainIds.length ? inArray(events.domainId, query.domainIds) : undefined,
    query.typeIds.length ? inArray(events.eventTypeId, query.typeIds) : undefined,
    query.cityIds.length ? inArray(events.cityId, query.cityIds) : undefined,
    // An event without a city is "elsewhere" too.
    query.excludedCityIds.length
      ? or(isNull(events.cityId), notInArray(events.cityId, query.excludedCityIds))
      : undefined,
    query.sponsors ? eq(events.seekingSponsors, true) : undefined,
  ];
  if (query.search !== null) {
    const text = searchedText();
    for (const pattern of searchPatterns(query.search))
      conditions.push(sql`${text} like ${pattern}`);
  }
  // Local dates are compared in each event's own time zone. The instant bounds are
  // looser by more than any UTC offset and only let the start-date index narrow rows.
  if (query.from !== null)
    conditions.push(
      sql`(${events.endsAt} at time zone ${events.timezone})::date >= ${query.from}::date`,
      gte(events.endsAt, new Date(Date.parse(`${query.from}T00:00:00Z`) - DAY_MS)),
    );
  if (query.to !== null)
    conditions.push(
      sql`(${events.startsAt} at time zone ${events.timezone})::date <= ${query.to}::date`,
      lt(events.startsAt, new Date(Date.parse(`${query.to}T00:00:00Z`) + 2 * DAY_MS)),
    );
  if (cursor) {
    const row = sql`(${events.startsAt}, ${events.id})`;
    const position = sql`(${cursor.startsAt}::timestamptz, ${cursor.id}::uuid)`;
    // Upcoming lists run forwards in time, past lists backwards.
    const forwards = !query.past;
    const operator = side === "after" ? (forwards ? sql`>` : sql`<`) : forwards ? sql`<=` : sql`>=`;
    conditions.push(sql`${row} ${operator} ${position}`);
  }
  return and(...conditions);
}

async function selectCards(
  query: ListQuery,
  cursor: CalendarCursor | null,
  side: CursorSide,
  locale: Locale,
  limit: number,
) {
  const { db } = await import("@/db");
  // The reader's language, else French, English, Arabic: never an empty title.
  const translation = db
    .select({
      title: eventTranslations.title,
      locale: eventTranslations.locale,
      summary: eventTranslations.summary,
    })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, events.id))
    .orderBy(
      sql`case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 when 'en' then 2 else 3 end`,
    )
    .limit(1)
    .as("translation");
  // "through" reads backwards from the cursor, so the rows nearest to it are kept.
  const inListOrder = side === "after";
  const ascending = query.past !== inListOrder;
  const rows = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: translation.title,
      titleLocale: translation.locale,
      summary: translation.summary,
      venueName: events.venueName,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      domainId: events.domainId,
      eventTypeId: events.eventTypeId,
      cityId: events.cityId,
      coverPublicId: events.coverPublicId,
      seekingSponsors: events.seekingSponsors,
      entryType: events.entryType,
      priceText: events.priceText,
      status: events.status,
      ctaMode: events.ctaMode,
      capacity: events.capacity,
      registeredCount: events.registeredCount,
      registrationOpensAt: events.registrationOpensAt,
      registrationClosesAt: events.registrationClosesAt,
      cursorStartsAt: startsAtText,
    })
    .from(events)
    .innerJoinLateral(translation, sql`true`)
    .where(listConditions(query, cursor, side))
    .orderBy(
      ...(ascending
        ? [asc(events.startsAt), asc(events.id)]
        : [desc(events.startsAt), desc(events.id)]),
    )
    .limit(limit);
  return inListOrder ? rows : rows.reverse();
}

function withoutCursor<Row extends { cursorStartsAt: string }>(rows: Row[]) {
  return rows.map((row) => {
    const item: Partial<Row> = { ...row };
    delete item.cursorStartsAt;
    return item as Omit<Row, "cursorStartsAt">;
  });
}

/**
 * One page of the public calendar: published events that have not ended (or, with
 * `past`, that have, newest first), keyset-paginated by start and id. Only the columns
 * an event card needs. Cached per argument until the list tag is invalidated.
 */
export async function listPublishedEvents(
  query: ListQuery,
  cursor: CalendarCursor | null,
  locale: Locale,
) {
  "use cache: remote";
  cacheTag(eventsListTag());
  cacheLife("hours");
  const rows = await selectCards(query, cursor, "after", locale, EVENTS.listPageSize + 1);
  const page = rows.slice(0, EVENTS.listPageSize);
  const last = page.at(-1);
  return {
    items: withoutCursor(page),
    nextCursor:
      rows.length > EVENTS.listPageSize && last
        ? { startsAt: last.cursorStartsAt, id: last.id }
        : null,
  };
}

/**
 * The events already shown before `cursor` (inclusive), in list order, so a "Load
 * more" address can render everything up to it. Bounded: the nearest rows are kept.
 */
export async function listPublishedEventsThrough(
  query: ListQuery,
  cursor: CalendarCursor,
  locale: Locale,
) {
  "use cache: remote";
  cacheTag(eventsListTag());
  cacheLife("hours");
  const limit = EVENTS.listPageSize * EVENTS.maxLoadedPages;
  return withoutCursor(await selectCards(query, cursor, "through", locale, limit));
}

export type EventListItem = Awaited<ReturnType<typeof listPublishedEvents>>["items"][number];

/** Published events that have not ended. Cached with the list. */
export async function countUpcomingEvents() {
  "use cache: remote";
  cacheTag(eventsListTag());
  cacheLife("hours");
  const { db } = await import("@/db");
  const [row] = await db
    .select({ total: count() })
    .from(events)
    .where(and(eq(events.status, "published"), gte(events.endsAt, sql`now()`)));
  return row?.total ?? 0;
}

/** How many events a calendar query lists in all, whatever the page. Cached with the list. */
export async function countPublishedEvents(query: ListQuery) {
  "use cache: remote";
  cacheTag(eventsListTag());
  cacheLife("hours");
  const { db } = await import("@/db");
  const [row] = await db
    .select({ total: count() })
    .from(events)
    .where(listConditions(query, null, "after"));
  return row?.total ?? 0;
}

/**
 * How many upcoming (or past) events each domain, type and city has, by entry id; an
 * entry without events is absent. One grouped read, cached with the list.
 */
export async function countEventsByTaxonomy(past: boolean): Promise<Record<string, number>> {
  "use cache: remote";
  cacheTag(eventsListTag());
  cacheLife("hours");
  const { db } = await import("@/db");
  const rows = await db
    .select({
      id: sql<string | null>`coalesce(${events.domainId}, ${events.eventTypeId}, ${events.cityId})`,
      total: count(),
    })
    .from(events)
    .where(
      and(
        eq(events.status, "published"),
        past ? lt(events.endsAt, sql`now()`) : gte(events.endsAt, sql`now()`),
      ),
    )
    .groupBy(sql`grouping sets ((${events.domainId}), (${events.eventTypeId}), (${events.cityId}))`)
    .limit(TAXONOMY.maxEntriesPerList * 3);
  return Object.fromEntries(rows.flatMap((row) => (row.id ? [[row.id, row.total]] : [])));
}

/** Internal editor read, uncached and authorized for each call. */
export async function getEventForOwner(eventId: string, afterDay?: string) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok) throw new AppError(access.code);
  if (afterDay !== undefined && !z.iso.date().safeParse(afterDay).success)
    throw new AppError("VALIDATION_FAILED");
  const scope =
    access.value.organizerId === null
      ? isNull(events.organizerId)
      : and(
          eq(events.organizerId, access.value.organizerId),
          eq(organizers.ownerUserId, access.value.userId),
          eq(organizers.status, "approved"),
        );
  return readEditorEvent(eventId, scope, afterDay);
}

/** The organizer's first event that completed editorial publication. */
export async function getFirstPublishedEventId(organizerId: string) {
  if (!(await requireOrganizerAccess(organizerId)).ok) return null;
  const { db } = await import("@/db");
  const [first] = await db
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        eq(events.organizerId, organizerId),
        isNotNull(events.submittedAt),
        isNotNull(events.publishedAt),
      ),
    )
    .orderBy(asc(events.publishedAt), asc(events.id))
    .limit(1);
  return first?.id ?? null;
}

/** The questions step's read: the event's questions, for whoever manages the event. */
export async function getQuestionsForOwner(eventId: string) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok) throw new AppError(access.code);
  const { db } = await import("@/db");
  return listQuestions(db, eventId);
}

/**
 * The whole event as the editor and the moderation review show it (first page of days).
 * Not authorized here: callers authorize first and pass the ownership condition.
 */
export async function readEditorEvent(eventId: string, scope: SQL | undefined, afterDay?: string) {
  const { db } = await import("@/db");
  const [event] = await db
    .select({
      id: events.id,
      slug: events.slug,
      organizerId: events.organizerId,
      status: events.status,
      moderationReason: events.moderationReason,
      contentLocale: events.contentLocale,
      submittedAt: events.submittedAt,
      recheckRequestedAt: events.recheckRequestedAt,
      isOnline: events.isOnline,
      domainId: events.domainId,
      eventTypeId: events.eventTypeId,
      cityId: events.cityId,
      venueName: events.venueName,
      venueAddress: events.venueAddress,
      latitude: events.latitude,
      longitude: events.longitude,
      timezone: events.timezone,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      coverPublicId: events.coverPublicId,
      websiteUrl: events.websiteUrl,
      sourceLabel: events.sourceLabel,
      sourceUrl: events.sourceUrl,
      organizerName: events.organizerName,
      organizerWebsiteUrl: events.organizerWebsiteUrl,
      entryType: events.entryType,
      priceText: events.priceText,
      capacity: events.capacity,
      registeredCount: events.registeredCount,
      // Any registration, cancelled ones included: their answers must stay valid.
      hasRegistrations: sql<boolean>`exists (select 1 from ${registrations} where ${registrations.eventId} = ${events.id})`,
      showRegisteredCount: events.showRegisteredCount,
      registrationOpensAt: events.registrationOpensAt,
      registrationClosesAt: events.registrationClosesAt,
      ctaMode: events.ctaMode,
      ctaUrl: events.ctaUrl,
      contactEmail: events.contactEmail,
      contactPhone: events.contactPhone,
      seekingSponsors: events.seekingSponsors,
      sponsorContactName: events.sponsorContactName,
      sponsorContactEmail: events.sponsorContactEmail,
      qrEnabled: events.qrEnabled,
      cardTemplateId: events.cardTemplateId,
      publishedAt: events.publishedAt,
    })
    .from(events)
    .leftJoin(organizers, eq(events.organizerId, organizers.id))
    .where(and(eq(events.id, eventId), scope))
    .limit(1);
  if (!event) return null;
  const [translations, days] = await Promise.all([
    db
      .select({
        locale: eventTranslations.locale,
        title: eventTranslations.title,
        summary: eventTranslations.summary,
        description: eventTranslations.description,
        program: eventTranslations.program,
        targetAudience: eventTranslations.targetAudience,
      })
      .from(eventTranslations)
      .where(eq(eventTranslations.eventId, eventId))
      .orderBy(asc(eventTranslations.locale))
      .limit(3),
    db
      .select({
        id: eventDays.id,
        dayDate: eventDays.dayDate,
        startsAt: eventDays.startsAt,
        endsAt: eventDays.endsAt,
        label: eventDays.label,
      })
      .from(eventDays)
      .where(
        and(
          eq(eventDays.eventId, eventId),
          afterDay === undefined ? undefined : gt(eventDays.dayDate, afterDay),
        ),
      )
      .orderBy(asc(eventDays.dayDate))
      .limit(EVENTS.daysPageSize + 1),
  ]);
  const page = days.slice(0, EVENTS.daysPageSize);
  return {
    ...event,
    translations,
    days: page,
    nextDayCursor: days.length > EVENTS.daysPageSize ? (page.at(-1)?.dayDate ?? null) : null,
  };
}

const PUBLIC_STATUSES = ["published", "cancelled"] as const;

/**
 * One public event by slug, in `locale` with the fr → en → ar fallback (the returned
 * translation says which language it is in). Published and cancelled events only;
 * drafts, submissions, rejected and archived events are `null` (the page answers 404).
 * Cached until its event, slug or organizer tag is invalidated.
 */
export async function getPublishedEventBySlug(slug: string, locale: Locale) {
  "use cache: remote";
  cacheTag(eventSlugTag(slug), taxonomyTag());
  cacheLife("max");
  const { db } = await import("@/db");
  const [event] = await db
    .select({
      id: events.id,
      slug: events.slug,
      status: events.status,
      organizerId: events.organizerId,
      sourceLabel: events.sourceLabel,
      sourceUrl: events.sourceUrl,
      organizerName: events.organizerName,
      organizerWebsiteUrl: events.organizerWebsiteUrl,
      domainId: events.domainId,
      eventTypeId: events.eventTypeId,
      cityId: events.cityId,
      venueName: events.venueName,
      venueAddress: events.venueAddress,
      isOnline: events.isOnline,
      latitude: events.latitude,
      longitude: events.longitude,
      timezone: events.timezone,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      coverPublicId: events.coverPublicId,
      websiteUrl: events.websiteUrl,
      entryType: events.entryType,
      priceText: events.priceText,
      capacity: events.capacity,
      registeredCount: events.registeredCount,
      showRegisteredCount: events.showRegisteredCount,
      registrationOpensAt: events.registrationOpensAt,
      registrationClosesAt: events.registrationClosesAt,
      ctaMode: events.ctaMode,
      ctaUrl: events.ctaUrl,
      contactEmail: events.contactEmail,
      contactPhone: events.contactPhone,
      seekingSponsors: events.seekingSponsors,
      sponsorContactName: events.sponsorContactName,
      organizer: {
        id: organizers.id,
        name: organizers.name,
        slug: organizers.slug,
        logoPublicId: organizers.logoPublicId,
        websiteUrl: organizers.websiteUrl,
        contactEmail: organizers.contactEmail,
        contactPhone: organizers.contactPhone,
      },
    })
    .from(events)
    .leftJoin(
      organizers,
      and(eq(events.organizerId, organizers.id), eq(organizers.status, "approved")),
    )
    .where(and(eq(events.slug, slug), inArray(events.status, [...PUBLIC_STATUSES])))
    .limit(1);
  if (!event) return null;
  cacheTag(eventTag(event.id));
  if (event.organizerId) cacheTag(organizerTag(event.organizerId));
  const [translations, days] = await Promise.all([
    db
      .select({
        locale: eventTranslations.locale,
        title: eventTranslations.title,
        summary: eventTranslations.summary,
        description: eventTranslations.description,
        program: eventTranslations.program,
        targetAudience: eventTranslations.targetAudience,
      })
      .from(eventTranslations)
      .where(eq(eventTranslations.eventId, event.id))
      .orderBy(
        sql`case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 when 'en' then 2 else 3 end`,
      )
      .limit(1),
    db
      .select({ startsAt: eventDays.startsAt, endsAt: eventDays.endsAt, label: eventDays.label })
      .from(eventDays)
      .where(eq(eventDays.eventId, event.id))
      .orderBy(asc(eventDays.dayDate))
      .limit(EVENTS.daysPageSize),
  ]);
  const translation = translations[0];
  if (!translation) return null;
  return {
    ...event,
    // An organizer that is not approved is not shown (the join found no row).
    organizer: event.organizer?.id ? event.organizer : null,
    translation,
    days,
  };
}

export type PublicEvent = NonNullable<Awaited<ReturnType<typeof getPublishedEventBySlug>>>;

/**
 * The registered count of a public event, for the widget organizers can turn on. Short
 * lifetime: the count changes often and is refreshed at most every minute.
 */
export async function getRegisteredCount(eventId: string) {
  "use cache: remote";
  cacheTag(eventCountTag(eventId));
  cacheLife("minutes");
  const { db } = await import("@/db");
  const [row] = await db
    .select({ count: events.registeredCount })
    .from(events)
    .where(and(eq(events.id, eventId), inArray(events.status, [...PUBLIC_STATUSES])))
    .limit(1);
  return row?.count ?? null;
}

/**
 * An organizer's public events: upcoming (soonest first) or past (latest first),
 * bounded. Cached with the organizer and the event list.
 */
export async function listOrganizerEvents(organizerId: string, past: boolean, locale: Locale) {
  "use cache: remote";
  cacheTag(organizerTag(organizerId), eventsListTag());
  cacheLife("hours");
  const { db } = await import("@/db");
  const translation = db
    .select({ title: eventTranslations.title, locale: eventTranslations.locale })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, events.id))
    .orderBy(
      sql`case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 when 'en' then 2 else 3 end`,
    )
    .limit(1)
    .as("translation");
  return db
    .select({
      id: events.id,
      slug: events.slug,
      title: translation.title,
      titleLocale: translation.locale,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      cityId: events.cityId,
      coverPublicId: events.coverPublicId,
      entryType: events.entryType,
      priceText: events.priceText,
      status: events.status,
    })
    .from(events)
    .innerJoinLateral(translation, sql`true`)
    .where(
      and(
        eq(events.organizerId, organizerId),
        inArray(events.status, [...PUBLIC_STATUSES]),
        past ? lt(events.endsAt, sql`now()`) : gte(events.endsAt, sql`now()`),
      ),
    )
    .orderBy(
      ...(past ? [desc(events.startsAt), desc(events.id)] : [asc(events.startsAt), asc(events.id)]),
    )
    .limit(EVENTS.organizerListMax);
}

/**
 * How many public events an organizer has: upcoming, past, and held (past and not
 * cancelled, the page's track record). Same cache tags as the lists.
 */
export async function countOrganizerEvents(organizerId: string) {
  "use cache: remote";
  cacheTag(organizerTag(organizerId), eventsListTag());
  cacheLife("hours");
  const { db } = await import("@/db");
  const ended = sql`${events.endsAt} < now()`;
  const [row] = await db
    .select({
      upcoming: sql<number>`count(*) filter (where not (${ended}))`.mapWith(Number),
      past: sql<number>`count(*) filter (where ${ended})`.mapWith(Number),
      held: sql<number>`count(*) filter (where ${ended} and ${events.status} = 'published')`.mapWith(
        Number,
      ),
    })
    .from(events)
    .where(and(eq(events.organizerId, organizerId), inArray(events.status, [...PUBLIC_STATUSES])));
  return { upcoming: row?.upcoming ?? 0, past: row?.past ?? 0, held: row?.held ?? 0 };
}
