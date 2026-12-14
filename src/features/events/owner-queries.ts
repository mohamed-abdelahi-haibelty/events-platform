import "server-only";
import { and, asc, count, desc, eq, gte, inArray, lt, ne, not, or, sql } from "drizzle-orm";

import { events, eventTranslations } from "@/db/schema/events";
import { optionRequests } from "@/db/schema/options";
import { sponsorInquiries } from "@/db/schema/sponsor-inquiries";
import { requireOrganizerAccess } from "@/lib/authz";
import { EVENT_AUTHORING, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import type { KeysetCursor } from "@/lib/keyset-cursor";

import { DRAFT_STATUSES, ownEventView, type OwnEventView } from "./lib/own-event-views";
import type { eventStatusSchema } from "./schemas";

/** Filter chips of the organizer's list; archived events appear under "all" only. */
/** Statuses an organizer can narrow a tab to (behind "Filters"). */
export const OWN_EVENT_STATUSES = [
  "published",
  "submitted",
  "draft",
  "rejected",
  "cancelled",
  "archived",
] as const;
export type OwnEventStatus = (typeof OWN_EVENT_STATUSES)[number];
/** `view` null: every tab, used by a search without a chosen tab. */
export type OwnEventQuery = {
  view: OwnEventView | null;
  status: OwnEventStatus | null;
  q: string | null;
};
type EventStatus = ReturnType<typeof eventStatusSchema.parse>;

const startsAtText = sql<string>`to_char(${events.startsAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** A paid option request the agency has not activated yet (it calls back). */
const optionsPending = () =>
  sql<boolean>`exists (select 1 from ${optionRequests} where ${optionRequests.eventId} = ${events.id} and ${optionRequests.status} in ('requested', 'quoted', 'accepted', 'paid'))`;

async function authorized(organizerId: string) {
  const access = await requireOrganizerAccess(organizerId);
  if (!access.ok) throw new AppError(access.code);
  const { db } = await import("@/db");
  return db;
}

/** The SQL side of `ownEventView`: the events listed under a tab at `now`. */
function viewCondition(view: OwnEventView, now: Date) {
  const drafts = inArray(events.status, [...DRAFT_STATUSES]);
  switch (view) {
    case "drafts":
      return drafts;
    case "upcoming":
      return and(inArray(events.status, ["published", "cancelled"]), gte(events.endsAt, now));
    case "past":
      return and(not(drafts), or(eq(events.status, "archived"), lt(events.endsAt, now)));
    default: {
      const unknown: never = view;
      throw new Error(`Unknown view ${String(unknown)}`);
    }
  }
}

/** A title search: any of the event's translations, wildcards in the text taken literally. */
function titleMatches(q: string) {
  const pattern = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
  return sql`exists (select 1 from ${eventTranslations} where ${eventTranslations.eventId} = ${events.id} and ${eventTranslations.title} ilike ${pattern})`;
}

/**
 * One page of the organizer's own events under a tab (or every tab): upcoming ones
 * soonest first, the others latest first (keyset on start, id). Private and uncached:
 * authorized for each call.
 */
export async function listOwnEvents(
  organizerId: string,
  { view, status, q }: OwnEventQuery,
  cursor: KeysetCursor | null,
  locale: Locale,
  now: Date,
) {
  const db = await authorized(organizerId);
  // The reader's language, else the content language: never an empty title.
  const translation = db
    .select({ title: eventTranslations.title })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, events.id))
    .orderBy(
      sql`case when ${eventTranslations.locale} = ${locale} then 0 when ${eventTranslations.locale} = ${events.contentLocale} then 1 else 2 end`,
    )
    .limit(1)
    .as("translation");
  const ascending = view === "upcoming";
  const rows = await db
    .select({
      id: events.id,
      slug: events.slug,
      status: events.status,
      title: translation.title,
      startsAt: events.startsAt,
      timezone: events.timezone,
      registeredCount: events.registeredCount,
      capacity: events.capacity,
      qrEnabled: events.qrEnabled,
      customCardEnabled: events.customCardEnabled,
      optionsPending: optionsPending(),
      submittedAt: events.submittedAt,
      moderationReason: events.moderationReason,
      coverPublicId: events.coverPublicId,
      cursorAt: startsAtText,
    })
    .from(events)
    .innerJoinLateral(translation, sql`true`)
    .where(
      and(
        eq(events.organizerId, organizerId),
        view ? viewCondition(view, now) : undefined,
        status ? eq(events.status, status) : undefined,
        q ? titleMatches(q) : undefined,
        cursor
          ? ascending
            ? sql`(${events.startsAt}, ${events.id}) > (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
            : sql`(${events.startsAt}, ${events.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(
      ...(ascending
        ? [asc(events.startsAt), asc(events.id)]
        : [desc(events.startsAt), desc(events.id)]),
    )
    .limit(EVENT_AUTHORING.listPageSize + 1);
  const page = rows.slice(0, EVENT_AUTHORING.listPageSize);
  const last = page.at(-1);
  return {
    items: page,
    next:
      rows.length > EVENT_AUTHORING.listPageSize && last
        ? { at: last.cursorAt, id: last.id }
        : null,
  };
}
export type OwnEvent = Awaited<ReturnType<typeof listOwnEvents>>["items"][number];

/**
 * The organizer's events per tab and, within each tab, per status (one grouped query);
 * `all` counts every event. With `q`, only the events whose title matches it.
 */
export async function countOwnEvents(
  organizerId: string,
  now: Date = new Date(),
  q: string | null = null,
) {
  const db = await authorized(organizerId);
  const rows = await db
    .select({
      status: events.status,
      ended: sql<boolean>`${events.endsAt} < ${now}`,
      total: count(),
    })
    .from(events)
    .where(and(eq(events.organizerId, organizerId), q ? titleMatches(q) : undefined))
    // By position: the two `now` parameters would not count as the same expression.
    .groupBy(sql`1`, sql`2`);
  const views = { upcoming: 0, drafts: 0, past: 0 } satisfies Record<OwnEventView, number>;
  const statuses: Record<OwnEventView, Partial<Record<EventStatus, number>>> = {
    upcoming: {},
    drafts: {},
    past: {},
  };
  for (const row of rows) {
    // Any date on the right side of `now` stands for the row's group.
    const view = ownEventView(row.status, row.ended ? new Date(0) : now, now);
    views[view] += row.total;
    statuses[view][row.status] = (statuses[view][row.status] ?? 0) + row.total;
  }
  return { ...views, statuses, all: rows.reduce((total, row) => total + row.total, 0) };
}

/**
 * The organizer's latest events (archived left out) for the workspace sidebar, which
 * shows the one being managed as the current event. Private and uncached.
 */
export async function listOwnEventSummaries(organizerId: string, locale: Locale) {
  const db = await authorized(organizerId);
  const translation = db
    .select({ title: eventTranslations.title })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, events.id))
    .orderBy(
      sql`case when ${eventTranslations.locale} = ${locale} then 0 when ${eventTranslations.locale} = ${events.contentLocale} then 1 else 2 end`,
    )
    .limit(1)
    .as("translation");
  return db
    .select({
      id: events.id,
      status: events.status,
      title: translation.title,
      startsAt: events.startsAt,
      timezone: events.timezone,
      coverPublicId: events.coverPublicId,
      qrEnabled: events.qrEnabled,
      customCardEnabled: events.customCardEnabled,
      optionsPending: optionsPending(),
      sponsorInbox: sql<boolean>`(${events.seekingSponsors} or exists (select 1 from ${sponsorInquiries} where ${sponsorInquiries.eventId} = ${events.id}))`,
    })
    .from(events)
    .innerJoinLateral(translation, sql`true`)
    .where(and(eq(events.organizerId, organizerId), ne(events.status, "archived")))
    .orderBy(desc(events.startsAt), desc(events.id))
    .limit(EVENT_AUTHORING.sidebarEvents);
}
