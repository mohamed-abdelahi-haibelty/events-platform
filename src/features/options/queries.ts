import "server-only";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { cache } from "react";
import { TZDate } from "@date-fns/tz";
import { differenceInCalendarDays } from "date-fns";
import { z } from "zod";

import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { eventStaff } from "@/db/schema/event-staff";
import { optionRequestCalls, optionRequestEvents, optionRequests } from "@/db/schema/options";
import { organizers } from "@/db/schema/organizers";
import { requireAdmin, requireEventAccess, requireOrganizerAccess } from "@/lib/authz";
import { DEFAULT_TIME_ZONE, OPTIONS, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { keysetPage, type KeysetCursor } from "@/lib/keyset-cursor";

import { CALL_PROMISE_MS } from "./lib/calls";
import type { QueueTab } from "./lib/queue-link";
import {
  PAID_OPTIONS,
  PENDING_OPTION_STATUSES,
  optionStage,
  type OptionStage,
  type OptionStatus,
  type PaidOption,
} from "./lib/status";

/**
 * An `events` column qualified with its table: in a select from `events` alone the
 * query builder writes bare column names, which inside a subquery would bind to the
 * subquery's own table.
 */
function outer(column: { name: string }) {
  return sql`${events}.${sql.identifier(column.name)}`;
}

/** The status of the event's latest request for `option`, or null if never asked. */
function latestStatus(option: PaidOption) {
  return sql<OptionStatus | null>`(select ${optionRequests.status} from ${optionRequests}
    where ${optionRequests.eventId} = ${outer(events.id)} and ${optionRequests.option} = ${option}
    order by ${optionRequests.createdAt} desc limit 1)`;
}

/** The event's request for `option` that the organizer can still withdraw, or null. */
function pendingRequestId(option: PaidOption) {
  return sql<string | null>`(select ${optionRequests.id} from ${optionRequests}
    where ${optionRequests.eventId} = ${outer(events.id)} and ${optionRequests.option} = ${option}
      and ${optionRequests.status} in ('requested', 'quoted', 'accepted', 'paid')
    order by ${optionRequests.createdAt} desc limit 1)`;
}

/** The event title in `locale`, else its content language, else any. */
function titleIn(locale: Locale) {
  return sql<string>`(select ${eventTranslations.title} from ${eventTranslations}
    where ${eventTranslations.eventId} = ${outer(events.id)}
    order by case when ${eventTranslations.locale} = ${locale} then 0
      when ${eventTranslations.locale} = ${outer(events.contentLocale)} then 1 else 2 end
    limit 1)`;
}

const requestColumns = {
  id: optionRequests.id,
  option: optionRequests.option,
  status: optionRequests.status,
  requestNote: optionRequests.requestNote,
  callbackPhone: optionRequests.callbackPhone,
  quoteAmount: optionRequests.quoteAmount,
  quoteCurrency: optionRequests.quoteCurrency,
  quoteValidUntil: optionRequests.quoteValidUntil,
  quoteNote: optionRequests.quoteNote,
  quotedAt: optionRequests.quotedAt,
  paymentDate: optionRequests.paymentDate,
  paymentMethod: optionRequests.paymentMethod,
  invoiceNumber: optionRequests.invoiceNumber,
  hasInvoiceFile: sql<boolean>`${optionRequests.invoicePublicId} is not null`,
  activatedAt: optionRequests.activatedAt,
  closingReason: optionRequests.closingReason,
  createdAt: optionRequests.createdAt,
};

async function historyOf(requestIds: string[]) {
  if (requestIds.length === 0) return [];
  const { db } = await import("@/db");
  return db
    .select({
      id: optionRequestEvents.id,
      requestId: optionRequestEvents.optionRequestId,
      from: optionRequestEvents.fromStatus,
      to: optionRequestEvents.toStatus,
      actorRole: optionRequestEvents.actorRole,
      actorName: user.name,
      note: optionRequestEvents.note,
      at: optionRequestEvents.createdAt,
    })
    .from(optionRequestEvents)
    .innerJoin(user, eq(user.id, optionRequestEvents.actorId))
    .where(inArray(optionRequestEvents.optionRequestId, requestIds))
    .orderBy(desc(optionRequestEvents.createdAt), desc(optionRequestEvents.id))
    .limit(OPTIONS.historyLimit);
}
export type OptionHistoryEntry = Awaited<ReturnType<typeof historyOf>>[number];

/**
 * The number the agency would call for this organizer: the organization's contact
 * number, else the owner's account number. Null when neither exists.
 */
async function knownPhone(organizerId: string, userId: string) {
  const { db } = await import("@/db");
  const [row] = await db
    .select({ contact: organizers.contactPhone, account: user.phone })
    .from(organizers)
    .innerJoin(user, eq(user.id, userId))
    .where(eq(organizers.id, organizerId))
    .limit(1);
  return row?.contact ?? row?.account ?? null;
}

/**
 * The organizer's options page: the event, and for each option what the organizer sees
 * (available, pending, active), its latest request (or none) with every earlier
 * request's history, and the number the agency would call. Authorized on every call:
 * `manage` access to an event that belongs to an organizer. Uncached.
 */
export async function getEventOptions(eventId: string, locale: Locale) {
  if (!z.uuid().safeParse(eventId).success) return null;
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok || access.value.organizerId === null) return null;
  const { organizerId, userId } = access.value;
  const now = new Date();
  const { db } = await import("@/db");
  const [event] = await db
    .select({
      id: events.id,
      title: titleIn(locale),
      status: events.status,
      startsAt: events.startsAt,
      timezone: events.timezone,
      qrEnabled: events.qrEnabled,
      customCardEnabled: events.customCardEnabled,
    })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return null;
  const phone = userId ? await knownPhone(organizerId, userId) : null;
  const requests = await db
    .select(requestColumns)
    .from(optionRequests)
    .where(eq(optionRequests.eventId, eventId))
    .orderBy(desc(optionRequests.createdAt), desc(optionRequests.id))
    .limit(OPTIONS.historyLimit);
  const history = await historyOf(requests.map((request) => request.id));
  const options = PAID_OPTIONS.map((option) => {
    const request = requests.find((candidate) => candidate.option === option) ?? null;
    return {
      option,
      stage: optionStage(
        option === "qr_scan" ? event.qrEnabled : event.customCardEnabled,
        request?.status ?? null,
      ),
      request,
      history: history.filter((entry) =>
        requests.some(
          (candidate) => candidate.id === entry.requestId && candidate.option === option,
        ),
      ),
    };
  });
  return { event, options, phone, now };
}
export type EventOptions = NonNullable<Awaited<ReturnType<typeof getEventOptions>>>;
export type OptionRequestView = NonNullable<EventOptions["options"][number]["request"]>;

const TAB_STATUSES: Record<QueueTab, readonly OptionStatus[]> = {
  todo: PENDING_OPTION_STATUSES,
  active: ["active"],
  closed: ["declined", "cancelled", "deactivated"],
};

/**
 * When a waiting request next needs someone: the planned follow-up, else the latest call,
 * else the day it was sent. The queue reads in this order, so whoever has waited longest
 * without an answer is always on top.
 */
const nextCallAt = sql`(case
  when ${optionRequests.followUpOn} is not null
    then ${optionRequests.followUpOn}::timestamp at time zone ${DEFAULT_TIME_ZONE}
  else coalesce(${optionRequests.lastCallAt}, ${optionRequests.createdAt}) end)`;

const isoMicroseconds = (value: SQL) =>
  sql<string>`to_char(${value} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** Organizer, contact, event title (any language) or number: what a caller would say. */
function matches(search: string | null): SQL[] {
  if (!search) return [];
  const escape = (value: string) => value.replace(/[\\%_]/g, (character) => `\\${character}`);
  const pattern = `%${escape(search)}%`;
  const digits = search.replace(/\D/g, "");
  const found = or(
    ilike(organizers.name, pattern),
    ilike(organizers.contactName, pattern),
    sql`exists (select 1 from ${eventTranslations}
      where ${eventTranslations.eventId} = ${outer(events.id)}
        and ${eventTranslations.title} ilike ${pattern})`,
    ...(digits.length >= 3 ? [ilike(optionRequests.callbackPhone, `%${digits}%`)] : []),
  );
  return found ? [found] : [];
}

async function adminDb() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  return db;
}

const queueColumns = {
  id: optionRequests.id,
  option: optionRequests.option,
  status: optionRequests.status,
  callbackPhone: optionRequests.callbackPhone,
  requestNote: optionRequests.requestNote,
  createdAt: optionRequests.createdAt,
  lastCallAt: optionRequests.lastCallAt,
  lastCallOutcome: optionRequests.lastCallOutcome,
  followUpOn: optionRequests.followUpOn,
  amount: optionRequests.quoteAmount,
  currency: optionRequests.quoteCurrency,
  activatedAt: optionRequests.activatedAt,
  closedAt: optionRequests.closedAt,
  closingReason: optionRequests.closingReason,
  eventId: optionRequests.eventId,
  eventStatus: events.status,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
  timezone: events.timezone,
  organizerName: organizers.name,
  contactName: organizers.contactName,
  requesterEmail: user.email,
};

type QueueRead = {
  tab: QueueTab;
  search: string | null;
  cursor: KeysetCursor | null;
  back: boolean;
};

/**
 * One page of the administrator's options queue (keyset, both ways). "To call back" has
 * one row per event, since one call settles both options, ordered by who needs a call
 * first; the other tabs list requests, the latest activated or closed first.
 */
export async function listOptionQueue(read: QueueRead, locale: Locale) {
  const db = await adminDb();
  const calling = read.tab === "todo";
  // Grouped by event: the group's moment is its most pressing request's.
  const at = calling
    ? sql`min(${nextCallAt})`
    : read.tab === "active"
      ? sql`coalesce(${optionRequests.activatedAt}, ${optionRequests.createdAt})`
      : sql`coalesce(${optionRequests.closedAt}, ${optionRequests.updatedAt})`;
  const key = calling ? optionRequests.eventId : optionRequests.id;
  const backward = read.back && read.cursor !== null;
  const ascending = calling !== backward;
  const position = read.cursor
    ? sql`(${at}, ${key}) ${sql.raw(ascending ? ">" : "<")} (${read.cursor.at}::timestamptz, ${read.cursor.id}::uuid)`
    : undefined;
  const where = and(
    inArray(optionRequests.status, [...TAB_STATUSES[read.tab]]),
    ...matches(read.search),
    calling ? undefined : position,
  );
  const direction = ascending ? asc : desc;
  const keys = db
    .select({ key: sql<string>`${key}`, cursorAt: isoMicroseconds(at) })
    .from(optionRequests)
    .innerJoin(events, eq(events.id, optionRequests.eventId))
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .where(where)
    .orderBy(direction(at), direction(key))
    .limit(OPTIONS.queuePageSize + 1)
    .$dynamic();
  const found = await (calling ? keys.groupBy(optionRequests.eventId).having(position) : keys);
  const page = keysetPage(found, OPTIONS.queuePageSize, read);
  const ids = page.rows.map((row) => row.key);
  const requests = ids.length
    ? await db
        .select({ ...queueColumns, eventTitle: titleIn(locale) })
        .from(optionRequests)
        .innerJoin(events, eq(events.id, optionRequests.eventId))
        .innerJoin(organizers, eq(organizers.id, events.organizerId))
        .innerJoin(user, eq(user.id, optionRequests.requestedBy))
        .where(and(inArray(key, ids), inArray(optionRequests.status, [...TAB_STATUSES[read.tab]])))
        .orderBy(optionRequests.createdAt, optionRequests.id)
        .limit(ids.length * PAID_OPTIONS.length)
    : [];
  const rows = page.rows.flatMap(({ key: rowKey }) => {
    const group = requests.filter((row) => (calling ? row.eventId : row.id) === rowKey);
    const [first] = group;
    if (!first) return [];
    const { option, status, ...shared } = first;
    const notes = [...new Set(group.flatMap((row) => row.requestNote ?? []))];
    return [
      {
        ...shared,
        requestNote: notes.join(" · ") || null,
        options: (group.length ? group : [{ option, status, id: first.id }]).map((row) => ({
          id: row.id,
          option: row.option,
          status: row.status,
        })),
      },
    ];
  });
  const cursorOf = (row: (typeof found)[number] | undefined) =>
    row ? { at: row.cursorAt, id: row.key } : null;
  return {
    rows,
    previous: page.hasPrevious ? cursorOf(page.rows[0]) : null,
    next: page.hasNext ? cursorOf(page.rows.at(-1)) : null,
  };
}
export type OptionQueueRow = Awaited<ReturnType<typeof listOptionQueue>>["rows"][number];

/**
 * How much each tab holds, for the same search, and what presses in "to call back" (an
 * event counts once there): nobody called within the promised day, or a follow-up is due.
 */
export async function countOptionQueue(search: string | null) {
  const db = await adminDb();
  const pending = inArray(optionRequests.status, [...PENDING_OPTION_STATUSES]);
  const [row] = await db
    .select({
      todo: sql<number>`count(distinct ${optionRequests.eventId}) filter (where ${pending})::int`,
      active: sql<number>`count(*) filter (where ${optionRequests.status} = 'active')::int`,
      closed: sql<number>`count(*) filter (where ${inArray(optionRequests.status, [...TAB_STATUSES.closed])})::int`,
      late: sql<number>`count(distinct ${optionRequests.eventId}) filter (where ${pending}
        and ${optionRequests.lastCallAt} is null and ${optionRequests.followUpOn} is null
        and ${optionRequests.createdAt} < now() - make_interval(secs => ${CALL_PROMISE_MS / 1000}))::int`,
      due: sql<number>`count(distinct ${optionRequests.eventId}) filter (where ${pending}
        and ${optionRequests.followUpOn} <= (now() at time zone ${DEFAULT_TIME_ZONE})::date)::int`,
    })
    .from(optionRequests)
    .innerJoin(events, eq(events.id, optionRequests.eventId))
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .where(and(...matches(search)));
  return row ?? { todo: 0, active: 0, closed: 0, late: 0, due: 0 };
}

/** The organizer to call next: first in the queue, on another event, not planned for later. */
async function nextToCall(eventId: string) {
  const { db } = await import("@/db");
  const [row] = await db
    .select({ id: optionRequests.id })
    .from(optionRequests)
    .where(
      and(
        inArray(optionRequests.status, [...PENDING_OPTION_STATUSES]),
        ne(optionRequests.eventId, eventId),
        sql`${nextCallAt} <= now()`,
      ),
    )
    .orderBy(asc(nextCallAt), asc(optionRequests.eventId), asc(optionRequests.id))
    .limit(1);
  return row?.id ?? null;
}

/** One request as an administrator handles it: event, organizer, the request and its history. */
export async function getOptionRequestForAdmin(requestId: string, locale: Locale) {
  const db = await adminDb();
  if (!z.uuid().safeParse(requestId).success) return null;
  const now = new Date();
  const [row] = await db
    .select({
      ...requestColumns,
      closedAt: optionRequests.closedAt,
      updatedAt: optionRequests.updatedAt,
      lastCallAt: optionRequests.lastCallAt,
      followUpOn: optionRequests.followUpOn,
      event: {
        id: events.id,
        slug: events.slug,
        title: titleIn(locale),
        status: events.status,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        timezone: events.timezone,
        registeredCount: events.registeredCount,
        capacity: events.capacity,
        /** The custom card shows only once a template is assigned. */
        hasTemplate: sql<boolean>`${events.cardTemplateId} is not null`,
      },
      organizer: {
        id: organizers.id,
        name: organizers.name,
        status: organizers.status,
        contactName: organizers.contactName,
      },
      requesterEmail: user.email,
    })
    .from(optionRequests)
    .innerJoin(events, eq(events.id, optionRequests.eventId))
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .innerJoin(user, eq(user.id, optionRequests.requestedBy))
    .where(eq(optionRequests.id, requestId))
    .limit(1);
  if (!row) return null;
  const [history, calls, [other], [lastDeal], [agents], next] = await Promise.all([
    historyOf([row.id]),
    db
      .select({
        id: optionRequestCalls.id,
        outcome: optionRequestCalls.outcome,
        note: optionRequestCalls.note,
        followUpOn: optionRequestCalls.followUpOn,
        authorName: user.name,
        at: optionRequestCalls.createdAt,
      })
      .from(optionRequestCalls)
      .innerJoin(user, eq(user.id, optionRequestCalls.authorId))
      .where(eq(optionRequestCalls.optionRequestId, row.id))
      .orderBy(desc(optionRequestCalls.createdAt), desc(optionRequestCalls.id))
      .limit(OPTIONS.historyLimit),
    // The event's other option: one call usually settles both.
    db
      .select({
        id: optionRequests.id,
        option: optionRequests.option,
        status: optionRequests.status,
      })
      .from(optionRequests)
      .where(and(eq(optionRequests.eventId, row.event.id), ne(optionRequests.option, row.option)))
      .orderBy(desc(optionRequests.createdAt), desc(optionRequests.id))
      .limit(1),
    // What this organizer paid last time, so a price is not proposed from memory.
    db
      .select({
        id: optionRequests.id,
        option: optionRequests.option,
        amount: optionRequests.quoteAmount,
        currency: optionRequests.quoteCurrency,
        at: optionRequests.activatedAt,
      })
      .from(optionRequests)
      .innerJoin(events, eq(events.id, optionRequests.eventId))
      .where(
        and(
          eq(events.organizerId, row.organizer.id),
          ne(optionRequests.id, row.id),
          isNotNull(optionRequests.activatedAt),
          isNotNull(optionRequests.quoteAmount),
        ),
      )
      .orderBy(desc(optionRequests.activatedAt), desc(optionRequests.id))
      .limit(1),
    db
      .select({ value: count() })
      .from(eventStaff)
      .where(and(eq(eventStaff.eventId, row.event.id), isNull(eventStaff.revokedAt))),
    nextToCall(row.event.id),
  ]);
  return {
    request: row,
    history,
    calls,
    other: other ?? null,
    lastDeal: lastDeal ?? null,
    scanAgents: agents?.value ?? 0,
    next,
    now,
  };
}
export type AdminOptionRequest = NonNullable<Awaited<ReturnType<typeof getOptionRequestForAdmin>>>;

/** The option and event of a request, for the page's title. */
export async function getOptionRequestTitle(requestId: string, locale: Locale) {
  const db = await adminDb();
  if (!z.uuid().safeParse(requestId).success) return null;
  const [row] = await db
    .select({ option: optionRequests.option, eventTitle: titleIn(locale) })
    .from(optionRequests)
    .innerJoin(events, eq(events.id, optionRequests.eventId))
    .where(eq(optionRequests.id, requestId))
    .limit(1);
  return row ?? null;
}

/** One event as the "Mes options" page lists it: each option's stage. */
export type OptionOverviewEvent = {
  id: string;
  title: string;
  status: string;
  startsAt: Date;
  timezone: string;
  coverPublicId: string | null;
  registeredCount: number;
  stages: Record<PaidOption, OptionStage>;
  /** The request waiting for the agency, which can be withdrawn from the list. */
  pendingRequests: Record<PaidOption, string | null>;
};

/**
 * Every event of the organizer (archived ones aside) with where each paid option stands,
 * soonest upcoming first, then past ones, plus the number the agency would call.
 * Authorized: the organizer's own events only. Uncached.
 */
export async function listOptionOverview(organizerId: string, locale: Locale) {
  const access = await requireOrganizerAccess(organizerId);
  if (!access.ok) throw new AppError(access.code);
  const { db } = await import("@/db");
  const rows = await db
    .select({
      id: events.id,
      title: titleIn(locale),
      status: events.status,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timezone: events.timezone,
      coverPublicId: events.coverPublicId,
      registeredCount: events.registeredCount,
      qrEnabled: events.qrEnabled,
      customCardEnabled: events.customCardEnabled,
      qrLatest: latestStatus("qr_scan"),
      cardLatest: latestStatus("custom_card"),
      qrRequestId: pendingRequestId("qr_scan"),
      cardRequestId: pendingRequestId("custom_card"),
    })
    .from(events)
    .where(and(eq(events.organizerId, organizerId), sql`${events.status} <> 'archived'`))
    .orderBy(desc(events.startsAt), desc(events.id))
    .limit(OPTIONS.overviewEvents);
  const now = new Date();
  const toView = (row: (typeof rows)[number]): OptionOverviewEvent => ({
    id: row.id,
    title: row.title,
    status: row.status,
    startsAt: row.startsAt,
    timezone: row.timezone,
    coverPublicId: row.coverPublicId,
    registeredCount: row.registeredCount,
    stages: {
      qr_scan: optionStage(row.qrEnabled, row.qrLatest),
      custom_card: optionStage(row.customCardEnabled, row.cardLatest),
    },
    pendingRequests: { qr_scan: row.qrRequestId, custom_card: row.cardRequestId },
  });
  const upcoming = rows
    .filter((row) => row.endsAt >= now)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map(toView);
  const past = rows.filter((row) => row.endsAt < now).map(toView);
  return { upcoming, past, phone: await knownPhone(organizerId, access.value.userId), now };
}

export type OptionOfferData = {
  eventId: string;
  title: string;
  /** Calendar days until it starts, in its time zone (0 once it has started). */
  daysLeft: number;
  registered: number;
  /** The event can still use an option: not cancelled, not archived, not over. */
  open: boolean;
  stages: Record<PaidOption, OptionStage>;
  /** The organizer already had the QR option on another event. */
  hadQrBefore: boolean;
  phoneKnown: boolean;
};

/**
 * What the screens of an event need to offer its paid options: their stages, whether the
 * event can still use them, and whether a tap can send at once (a number is known).
 * Only for the organizer's owner (the one who can ask); anyone else, a scan agent or an
 * administrator, gets null. Memoized per request: several parts of one page may ask.
 */
export const getOptionOffer = cache(
  async (eventId: string, locale: Locale): Promise<OptionOfferData | null> => {
    if (!z.uuid().safeParse(eventId).success) return null;
    const access = await requireEventAccess(eventId, "manage");
    if (!access.ok || access.value.organizerId === null) return null;
    const { organizerId, userId } = access.value;
    const { db } = await import("@/db");
    const [row] = await db
      .select({
        title: titleIn(locale),
        status: events.status,
        startsAt: events.startsAt,
        endsAt: events.endsAt,
        timezone: events.timezone,
        registered: events.registeredCount,
        qrEnabled: events.qrEnabled,
        customCardEnabled: events.customCardEnabled,
        qrLatest: latestStatus("qr_scan"),
        cardLatest: latestStatus("custom_card"),
        ownerUserId: organizers.ownerUserId,
        hadQrBefore: sql<boolean>`exists (select 1 from ${events} as other
          where other.organizer_id = ${outer(events.organizerId)}
            and other.id <> ${outer(events.id)} and other.qr_enabled)`,
      })
      .from(events)
      .innerJoin(organizers, eq(organizers.id, events.organizerId))
      .where(eq(events.id, eventId))
      .limit(1);
    if (!row || row.ownerUserId !== userId) return null;
    const now = new Date();
    return {
      eventId,
      title: row.title,
      daysLeft: Math.max(
        differenceInCalendarDays(
          new TZDate(row.startsAt, row.timezone),
          new TZDate(now, row.timezone),
        ),
        0,
      ),
      registered: row.registered,
      open: row.status !== "cancelled" && row.status !== "archived" && row.endsAt > now,
      stages: {
        qr_scan: optionStage(row.qrEnabled, row.qrLatest),
        custom_card: optionStage(row.customCardEnabled, row.cardLatest),
      },
      hadQrBefore: row.hadQrBefore,
      phoneKnown: (await knownPhone(organizerId, userId)) !== null,
    };
  },
);

/**
 * The organizer's soonest event still to come (draft to published) without the QR option
 * and without a request for it: the one the events list offers it for. An event starting
 * before the agency would have called back is left out. Authorized by the caller (the
 * organizer's own list).
 */
export async function soonestEventWithoutQr(organizerId: string, now: Date) {
  const { db } = await import("@/db");
  const [row] = await db
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        eq(events.organizerId, organizerId),
        inArray(events.status, ["draft", "submitted", "published"]),
        eq(events.qrEnabled, false),
        gt(events.startsAt, new Date(now.getTime() + CALL_PROMISE_MS)),
        sql`not exists (select 1 from ${optionRequests}
          where ${optionRequests.eventId} = ${outer(events.id)}
            and ${optionRequests.option} = 'qr_scan'
            and ${inArray(optionRequests.status, [...PENDING_OPTION_STATUSES])})`,
      ),
    )
    .orderBy(events.startsAt, events.id)
    .limit(1);
  return row?.id ?? null;
}
