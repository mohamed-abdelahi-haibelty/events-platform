import "server-only";
import { and, count, desc, eq, ne, sql } from "drizzle-orm";

import { events, eventTranslations } from "@/db/schema/events";
import { sponsorInquiries } from "@/db/schema/sponsor-inquiries";
import { requireOrganizerAccess } from "@/lib/authz";
import { EVENT_AUTHORING, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import type { KeysetCursor } from "@/lib/keyset-cursor";

import type { eventStatusSchema } from "./schemas";

/** Filter chips of the organizer's list; archived events appear under "all" only. */
export const OWN_EVENT_FILTERS = [
  "all",
  "published",
  "submitted",
  "draft",
  "rejected",
  "cancelled",
] as const;
export type OwnEventFilter = (typeof OWN_EVENT_FILTERS)[number];
type EventStatus = ReturnType<typeof eventStatusSchema.parse>;

const startsAtText = sql<string>`to_char(${events.startsAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

async function authorized(organizerId: string) {
  const access = await requireOrganizerAccess(organizerId);
  if (!access.ok) throw new AppError(access.code);
  const { db } = await import("@/db");
  return db;
}

/**
 * One page of the organizer's own events, latest start first (keyset on start, id).
 * Private and uncached: authorized for each call.
 */
export async function listOwnEvents(
  organizerId: string,
  filter: OwnEventFilter,
  cursor: KeysetCursor | null,
  locale: Locale,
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
        filter === "all" ? undefined : eq(events.status, filter),
        cursor
          ? sql`(${events.startsAt}, ${events.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(events.startsAt), desc(events.id))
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

/** Events per status, for the filter chips (one grouped query). */
export async function countOwnEvents(organizerId: string) {
  const db = await authorized(organizerId);
  const rows = await db
    .select({ status: events.status, total: count() })
    .from(events)
    .where(eq(events.organizerId, organizerId))
    .groupBy(events.status);
  const counts = Object.fromEntries(rows.map((row) => [row.status, row.total])) as Partial<
    Record<EventStatus, number>
  >;
  return { ...counts, all: rows.reduce((total, row) => total + row.total, 0) };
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
      sponsorInbox: sql<boolean>`(${events.seekingSponsors} or exists (select 1 from ${sponsorInquiries} where ${sponsorInquiries.eventId} = ${events.id}))`,
    })
    .from(events)
    .innerJoinLateral(translation, sql`true`)
    .where(and(eq(events.organizerId, organizerId), ne(events.status, "archived")))
    .orderBy(desc(events.startsAt), desc(events.id))
    .limit(EVENT_AUTHORING.sidebarEvents);
}
