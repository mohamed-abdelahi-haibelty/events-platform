import "server-only";

import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { auditLog } from "@/db/schema/audit";
import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { supportRequests } from "@/db/schema/support-requests";
import { requireAdmin } from "@/lib/authz";
import { ADMIN, DEFAULT_TIME_ZONE, SUPPORT, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { keysetPage, type KeysetCursor, type KeysetPosition } from "@/lib/keyset-cursor";
import { listEventTitles } from "@/features/events/event-titles";
import { getOrganizerForUser } from "@/features/organizers/queries";

import {
  statusesOf,
  SUPPORT_CALL_PROMISE_MS,
  type SupportSort,
  type SupportView,
} from "./lib/list";
import {
  isOpenStatus,
  OPEN_SUPPORT_STATUSES,
  SUPPORT_STATUSES,
  type SupportKind,
} from "./lib/status";

// Data boundary (no agency canvassing): every read here selects from support_requests,
// organizers, the administrators' own accounts and an event's public fields (title,
// date, status, registered count). Never a registration, a participant or a list.

/** Postgres keeps microseconds; the cursor must too (see `KeysetCursor`). */
const cursorAt = sql<string>`to_char(${supportRequests.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

const before = (cursor: KeysetCursor | null): SQL[] =>
  cursor
    ? [
        sql`(${supportRequests.createdAt}, ${supportRequests.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`,
      ]
    : [];

function pageOf<Row extends { id: string; cursorAt: string }>(rows: Row[], size: number) {
  const page = rows.slice(0, size);
  const last = page.at(-1);
  return {
    rows: page,
    next: rows.length > size && last ? { at: last.cursorAt, id: last.id } : null,
  };
}

async function withTitles<Row extends { eventId: string | null }>(rows: Row[], locale: Locale) {
  const titles = await listEventTitles(
    rows.flatMap((row) => (row.eventId ? [row.eventId] : [])),
    locale,
  );
  return rows.map((row) => ({
    ...row,
    eventTitle: row.eventId ? (titles.get(row.eventId) ?? null) : null,
  }));
}

/** The approved organizer of the signed-in user, else `null`. */
async function ownOrganizer() {
  const organizer = await getOrganizerForUser();
  return organizer?.status === "approved" ? organizer : null;
}

/**
 * What a request needs: the organizer, the number to call (theirs, else the account's)
 * and the event they came from, when it is one of theirs.
 */
export async function getSupportRequestForm(locale: Locale, eventId: string | null) {
  const organizer = await ownOrganizer();
  if (!organizer) return null;
  const { db } = await import("@/db");
  const { requireUser } = await import("@/lib/authz");
  const actor = await requireUser();
  if (!actor.ok) return null;
  const [account] = await db
    .select({ phone: user.phone })
    .from(user)
    .where(eq(user.id, actor.value.userId))
    .limit(1);
  const own = eventId
    ? await db
        .select({ id: events.id, eventId: events.id })
        .from(events)
        .where(and(eq(events.id, eventId), eq(events.organizerId, organizer.id)))
        .limit(1)
    : [];
  const [event] = await withTitles(own, locale);
  return {
    organizerId: organizer.id,
    phone: organizer.contactPhone ?? account?.phone ?? "",
    event: event ? { id: event.id, title: event.eventTitle ?? "" } : null,
  };
}

/**
 * The organizer's own requests, newest first: status and the agency's public reply.
 * Internal notes and the owner are never selected here.
 */
export async function listOwnSupportRequests(cursor: KeysetCursor | null, locale: Locale) {
  const organizer = await ownOrganizer();
  if (!organizer) return null;
  const { db } = await import("@/db");
  const rows = await db
    .select({
      id: supportRequests.id,
      kind: supportRequests.kind,
      status: supportRequests.status,
      message: supportRequests.message,
      eventId: supportRequests.eventId,
      contactMethod: supportRequests.contactMethod,
      contactValue: supportRequests.contactValue,
      publicNote: supportRequests.publicNote,
      createdAt: supportRequests.createdAt,
      cursorAt,
    })
    .from(supportRequests)
    .where(and(eq(supportRequests.organizerId, organizer.id), ...before(cursor)))
    .orderBy(desc(supportRequests.createdAt), desc(supportRequests.id))
    .limit(SUPPORT.pageSize + 1);
  const page = pageOf(rows, SUPPORT.pageSize);
  return { ...page, rows: await withTitles(page.rows, locale) };
}
export type OwnSupportRequest = NonNullable<
  Awaited<ReturnType<typeof listOwnSupportRequests>>
>["rows"][number];

async function adminDb() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  return { db, adminId: actor.value.userId };
}

/** A person's display name; accounts without one show their email address. */
const displayName = sql<string>`coalesce(nullif(trim(${user.name}), ''), ${user.email})`;

/**
 * The administrators who can own a request (active admins): the viewer first, then by
 * name. Bounded; the viewer is always listed so "assign to me" is always possible.
 */
export async function listSupportOwners() {
  const { db, adminId } = await adminDb();
  return db
    .select({ id: user.id, name: displayName })
    .from(user)
    .where(and(eq(user.role, "admin"), or(isNull(user.banned), eq(user.banned, false))))
    .orderBy(desc(sql`${user.id} = ${adminId}`), asc(displayName), asc(user.id))
    .limit(ADMIN.summaryMaxRecipients);
}
export type SupportOwner = Awaited<ReturnType<typeof listSupportOwners>>[number];

export type SupportFilters = {
  kind: SupportKind | null;
  /** An administrator's id, or "none" for unassigned requests. */
  owner: string | null;
};
export type SupportListFilters = SupportFilters & {
  status: SupportView;
  search: string | null;
  sort: SupportSort;
};

const listColumns = {
  id: supportRequests.id,
  kind: supportRequests.kind,
  status: supportRequests.status,
  contactMethod: supportRequests.contactMethod,
  contactValue: supportRequests.contactValue,
  preferredTime: supportRequests.preferredTime,
  assigneeId: supportRequests.assigneeId,
  followUpOn: supportRequests.followUpOn,
  eventId: supportRequests.eventId,
  createdAt: supportRequests.createdAt,
  organizerName: organizers.name,
};

/** Today at the agency. */
const agencyDay = sql`(now() at time zone ${DEFAULT_TIME_ZONE})::date`;
const isDue = sql`(${inArray(supportRequests.status, [...OPEN_SUPPORT_STATUSES])}
  and ${supportRequests.followUpOn} <= ${agencyDay})`;

/**
 * A single moment that reads open work by urgency: requests nobody has called, the oldest
 * first; then follow-ups whose day has come; then the rest by date. The first two groups
 * are moved far into the past, so one keyset order serves the whole list.
 */
const urgency = sql`(case
  when ${supportRequests.status} = 'new' then ${supportRequests.createdAt} - interval '400 years'
  when ${isDue} then ${supportRequests.followUpOn}::timestamp at time zone ${DEFAULT_TIME_ZONE} - interval '200 years'
  else ${supportRequests.createdAt} end)`;

function filterConditions(filters: SupportFilters): SQL[] {
  const conditions: SQL[] = [];
  if (filters.kind) conditions.push(eq(supportRequests.kind, filters.kind));
  if (filters.owner === "none") conditions.push(isNull(supportRequests.assigneeId));
  else if (filters.owner && z.uuid().safeParse(filters.owner).success)
    conditions.push(eq(supportRequests.assigneeId, filters.owner));
  return conditions;
}

/** Organizer, event title (any language) or number: what someone calling back would say. */
function searchConditions(search: string | null): SQL[] {
  if (!search) return [];
  const pattern = `%${search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
  const digits = search.replace(/\D/g, "");
  const found = or(
    ilike(organizers.name, pattern),
    ilike(supportRequests.contactValue, pattern),
    sql`exists (select 1 from ${eventTranslations}
      where ${eventTranslations.eventId} = ${supportRequests.eventId}
        and ${eventTranslations.title} ilike ${pattern})`,
    ...(digits.length >= 3 ? [ilike(supportRequests.contactValue, `%${digits}%`)] : []),
  );
  return found ? [found] : [];
}

/** One page of the pipeline as a list (keyset, both ways), in the chosen order. */
export async function listSupportRequests(
  filters: SupportListFilters,
  position: KeysetPosition,
  locale: Locale,
) {
  const { db } = await adminDb();
  const { cursor } = position;
  const at = filters.sort === "priority" ? urgency : sql`${supportRequests.createdAt}`;
  const ascending = (filters.sort !== "newest") !== (position.back && cursor !== null);
  const direction = ascending ? asc : desc;
  const read = await db
    .select({
      ...listColumns,
      cursorAt: sql<string>`to_char(${at} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(supportRequests)
    .innerJoin(organizers, eq(organizers.id, supportRequests.organizerId))
    .where(
      and(
        inArray(supportRequests.status, [...statusesOf(filters.status)]),
        filters.status === "due" ? isDue : undefined,
        ...filterConditions(filters),
        ...searchConditions(filters.search),
        cursor
          ? sql`(${at}, ${supportRequests.id}) ${sql.raw(ascending ? ">" : "<")} (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(direction(at), direction(supportRequests.id))
    .limit(SUPPORT.pageSize + 1);
  const page = keysetPage(read, SUPPORT.pageSize, position);
  const cursorOf = (row: (typeof read)[number] | undefined) =>
    row ? { at: row.cursorAt, id: row.id } : null;
  return {
    rows: await withTitles(page.rows, locale),
    previous: page.hasPrevious ? cursorOf(page.rows[0]) : null,
    next: page.hasNext ? cursorOf(page.rows.at(-1)) : null,
  };
}
export type SupportListRow = Awaited<ReturnType<typeof listSupportRequests>>["rows"][number];

/** How many requests each tab holds for the same filters, and how many calls are late. */
export async function countSupportRequests(filters: SupportFilters & { search: string | null }) {
  const { db } = await adminDb();
  const open = inArray(supportRequests.status, [...OPEN_SUPPORT_STATUSES]);
  const [row] = await db
    .select({
      todo: sql<number>`count(*) filter (where ${open})::int`,
      new: sql<number>`count(*) filter (where ${supportRequests.status} = 'new')::int`,
      due: sql<number>`count(*) filter (where ${isDue})::int`,
      finished: sql<number>`count(*) filter (where not ${open})::int`,
      all: sql<number>`count(*)::int`,
      late: sql<number>`count(*) filter (where ${supportRequests.status} = 'new'
        and ${supportRequests.createdAt} < now() - make_interval(secs => ${SUPPORT_CALL_PROMISE_MS / 1000}))::int`,
    })
    .from(supportRequests)
    .innerJoin(organizers, eq(organizers.id, supportRequests.organizerId))
    .where(and(...filterConditions(filters), ...searchConditions(filters.search)));
  return row ?? { todo: 0, new: 0, due: 0, finished: 0, all: 0, late: 0 };
}

/**
 * The pipeline as a board (bounded per column): open stages by urgency, finished ones
 * most recent first.
 */
export async function listSupportBoard(filters: SupportFilters, locale: Locale) {
  const { db } = await adminDb();
  const columns = await Promise.all(
    SUPPORT_STATUSES.map(async (status) => {
      const order = isOpenStatus(status)
        ? [asc(urgency), asc(supportRequests.id)]
        : [desc(supportRequests.createdAt), desc(supportRequests.id)];
      const rows = await db
        .select({
          ...listColumns,
          total: sql<number>`count(*) over ()::int`,
        })
        .from(supportRequests)
        .innerJoin(organizers, eq(organizers.id, supportRequests.organizerId))
        .where(and(eq(supportRequests.status, status), ...filterConditions(filters)))
        .orderBy(...order)
        .limit(SUPPORT.boardColumnSize);
      return { status, total: rows[0]?.total ?? 0, rows };
    }),
  );
  const titled = await withTitles(
    columns.flatMap((column) => column.rows),
    locale,
  );
  return columns.map((column) => ({
    status: column.status,
    total: column.total,
    rows: titled.filter((row) => row.status === column.status),
  }));
}
/** What the list and the board both show of a request. */
export type SupportCardRow = Omit<SupportListRow, "cursorAt">;

const timelineMetadata = z.object({ from: z.string().optional(), to: z.string().optional() });

/**
 * One request as an administrator handles it: the request, the organizer, the event's
 * public information and registered count (never its registrations), and the timeline.
 */
export async function getSupportRequestForAdmin(requestId: string, locale: Locale) {
  const { db } = await adminDb();
  if (!z.uuid().safeParse(requestId).success) return null;
  const [row] = await db
    .select({
      id: supportRequests.id,
      kind: supportRequests.kind,
      status: supportRequests.status,
      message: supportRequests.message,
      contactMethod: supportRequests.contactMethod,
      contactValue: supportRequests.contactValue,
      preferredTime: supportRequests.preferredTime,
      assigneeId: supportRequests.assigneeId,
      internalNotes: supportRequests.internalNotes,
      publicNote: supportRequests.publicNote,
      publicNoteAt: supportRequests.publicNoteAt,
      followUpOn: supportRequests.followUpOn,
      createdAt: supportRequests.createdAt,
      organizer: { id: organizers.id, name: organizers.name, slug: organizers.slug },
      eventId: supportRequests.eventId,
    })
    .from(supportRequests)
    .innerJoin(organizers, eq(organizers.id, supportRequests.organizerId))
    .where(eq(supportRequests.id, requestId))
    .limit(1);
  if (!row) return null;
  const { eventId, ...request } = row;
  const [eventRow] = eventId
    ? await db
        .select({
          id: events.id,
          slug: events.slug,
          status: events.status,
          startsAt: events.startsAt,
          timeZone: events.timezone,
          registeredCount: events.registeredCount,
        })
        .from(events)
        .where(eq(events.id, eventId))
        .limit(1)
    : [];
  const titles = eventRow
    ? await listEventTitles([eventRow.id], locale)
    : new Map<string, string>();
  const event = eventRow ? { ...eventRow, title: titles.get(eventRow.id) ?? "" } : null;
  const history = await db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      actorRole: auditLog.actorRole,
      actorName: displayName,
      metadata: auditLog.metadata,
      at: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .where(and(eq(auditLog.entityType, "support_request"), eq(auditLog.entityId, requestId)))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(SUPPORT.timelineLimit);
  return {
    request,
    event,
    history: history.map(({ metadata, ...entry }) => {
      const parsed = timelineMetadata.safeParse(metadata);
      return {
        ...entry,
        from: parsed.success ? (parsed.data.from ?? null) : null,
        to: parsed.success ? (parsed.data.to ?? null) : null,
      };
    }),
  };
}
export type AdminSupportRequest = NonNullable<
  Awaited<ReturnType<typeof getSupportRequestForAdmin>>
>;
