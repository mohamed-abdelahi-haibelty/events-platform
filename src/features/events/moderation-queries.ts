import "server-only";

import { and, asc, desc, eq, exists, ilike, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { auditLog } from "@/db/schema/audit";
import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { requireAdmin } from "@/lib/authz";
import { ADMIN, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import type { KeysetCursor } from "@/lib/keyset-cursor";

import type { ModerationQueueParams, ModerationTab } from "./lib/moderation-queue";
import { readEditorEvent } from "./queries";

// Administrator reads for event moderation. Each one authorizes on its own call (a layout
// is not a boundary) and none is cached: drafts and review notes are not public.

async function adminDb() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  return db;
}

/** What waits in the review tab: new submissions, and published events that changed. */
const inReview = or(
  eq(events.status, "submitted"),
  and(eq(events.status, "published"), isNotNull(events.recheckRequestedAt)),
);

function tabCondition(tab: ModerationTab): SQL | undefined {
  return tab === "review" ? inReview : eq(events.status, tab);
}

/**
 * The review tab waits longest first, by the moment the event entered it; the other
 * tabs show the latest change first.
 */
function tabOrder(tab: ModerationTab) {
  const key =
    tab === "review"
      ? sql`coalesce(case when ${events.status} = 'submitted' then ${events.submittedAt} else ${events.recheckRequestedAt} end, ${events.createdAt})`
      : sql`${events.updatedAt}`;
  return { key, oldestFirst: tab === "review" };
}

/** `%`, `_` and `\` in a search are literal characters, not patterns. */
function containsPattern(text: string) {
  return `%${text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

/** One page of a moderation tab, with optional title search (any language). */
export async function listModerationQueue(params: ModerationQueueParams, locale: Locale) {
  const db = await adminDb();
  const { key, oldestFirst } = tabOrder(params.tab);
  const conditions: (SQL | undefined)[] = [tabCondition(params.tab)];
  if (params.q)
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(eventTranslations)
          .where(
            and(
              eq(eventTranslations.eventId, events.id),
              ilike(eventTranslations.title, containsPattern(params.q)),
            ),
          ),
      ),
    );
  if (params.cursor) {
    const position = sql`(${params.cursor.at}::timestamptz, ${params.cursor.id}::uuid)`;
    conditions.push(
      oldestFirst
        ? sql`(${key}, ${events.id}) > ${position}`
        : sql`(${key}, ${events.id}) < ${position}`,
    );
  }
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
  const order = oldestFirst ? asc : desc;
  const rows = await db
    .select({
      id: events.id,
      title: translation.title,
      status: events.status,
      recheckRequestedAt: events.recheckRequestedAt,
      organizerName: organizers.name,
      sourceLabel: events.sourceLabel,
      startsAt: events.startsAt,
      timezone: events.timezone,
      cityId: events.cityId,
      isOnline: events.isOnline,
      coverPublicId: events.coverPublicId,
      waitingSince: sql<Date>`${key}`.mapWith(events.updatedAt),
      cursorAt: sql<string>`to_char(${key} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(events)
    .innerJoinLateral(translation, sql`true`)
    .leftJoin(organizers, eq(organizers.id, events.organizerId))
    .where(and(...conditions))
    .orderBy(order(key), order(events.id))
    .limit(ADMIN.pageSize + 1);
  const page = rows.slice(0, ADMIN.pageSize);
  const last = page.at(-1);
  const next: KeysetCursor | null =
    rows.length > ADMIN.pageSize && last ? { at: last.cursorAt, id: last.id } : null;
  const items = page.map((entry) => {
    const { cursorAt, ...row } = entry;
    void cursorAt;
    return row;
  });
  return { rows: items, next };
}
export type ModerationRow = Awaited<ReturnType<typeof listModerationQueue>>["rows"][number];

/** Events per tab, for the tab counters (one aggregate query). */
export async function countModerationTabs(): Promise<Record<ModerationTab, number>> {
  const db = await adminDb();
  const tab = (name: ModerationTab) =>
    sql<number>`count(*) filter (where ${tabCondition(name)})`.mapWith(Number);
  const [row] = await db
    .select({
      review: tab("review"),
      published: tab("published"),
      rejected: tab("rejected"),
      cancelled: tab("cancelled"),
      archived: tab("archived"),
    } satisfies Record<ModerationTab, SQL<number>>)
    .from(events);
  return {
    review: row?.review ?? 0,
    published: row?.published ?? 0,
    rejected: row?.rejected ?? 0,
    cancelled: row?.cancelled ?? 0,
    archived: row?.archived ?? 0,
  };
}

/**
 * One event as the moderator checks it: the whole event (for the preview), its
 * organizer and that organizer's verification status.
 */
export async function getEventForModeration(eventId: string) {
  await adminDb();
  if (!z.uuid().safeParse(eventId).success) return null;
  const event = await readEditorEvent(eventId, undefined);
  if (!event) return null;
  const { db } = await import("@/db");
  const [organizer] = event.organizerId
    ? await db
        .select({
          id: organizers.id,
          name: organizers.name,
          slug: organizers.slug,
          status: organizers.status,
          logoPublicId: organizers.logoPublicId,
          websiteUrl: organizers.websiteUrl,
          contactEmail: organizers.contactEmail,
          contactPhone: organizers.contactPhone,
        })
        .from(organizers)
        .where(eq(organizers.id, event.organizerId))
        .limit(1)
    : [];
  return { ...event, organizer: organizer ?? null };
}

const metadataSchema = z.object({ reason: z.string().optional() });

/** The event's audit entries, newest first, with the actor's display name. */
export async function listEventTimeline(eventId: string) {
  const db = await adminDb();
  if (!z.uuid().safeParse(eventId).success) return [];
  const rows = await db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      actorRole: auditLog.actorRole,
      actorName: user.name,
      actorFirstName: user.firstName,
      actorLastName: user.lastName,
      metadata: auditLog.metadata,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .where(and(eq(auditLog.entityType, "event"), eq(auditLog.entityId, eventId)))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(ADMIN.timelineLimit);
  return rows.map(({ actorFirstName, actorLastName, actorName, metadata, ...row }) => {
    const profileName = [actorFirstName, actorLastName].filter(Boolean).join(" ").trim();
    const parsed = metadataSchema.safeParse(metadata);
    return {
      ...row,
      actorName: profileName || actorName,
      reason: parsed.success ? (parsed.data.reason ?? null) : null,
    };
  });
}
