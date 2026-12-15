import "server-only";

import { and, desc, eq, gt, inArray, sql, type SQL } from "drizzle-orm";
import { cache } from "react";
import { TZDate } from "@date-fns/tz";
import { differenceInCalendarDays } from "date-fns";
import { z } from "zod";

import { user } from "@/db/schema/auth";
import { events, eventTranslations } from "@/db/schema/events";
import { optionRequestEvents, optionRequests } from "@/db/schema/options";
import { organizers } from "@/db/schema/organizers";
import { requireAdmin, requireEventAccess, requireOrganizerAccess } from "@/lib/authz";
import { OPTIONS, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import type { KeysetCursor } from "@/lib/keyset-cursor";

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

/** The administrator's tabs: who to call back now, what is active, and closed. */
export const QUEUE_TABS = ["todo", "active", "closed"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];

const TAB_STATUSES: Record<QueueTab, readonly OptionStatus[]> = {
  todo: PENDING_OPTION_STATUSES,
  active: ["active"],
  closed: ["declined", "cancelled", "deactivated"],
};

/** One page of the administrator's options queue, newest first (keyset). */
export async function listOptionQueue(
  params: { tab: QueueTab; cursor: KeysetCursor | null },
  locale: Locale,
) {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  const conditions: SQL[] = [inArray(optionRequests.status, [...TAB_STATUSES[params.tab]])];
  if (params.cursor)
    conditions.push(
      sql`(${optionRequests.createdAt}, ${optionRequests.id}) < (${params.cursor.at}::timestamptz, ${params.cursor.id}::uuid)`,
    );
  const rows = await db
    .select({
      id: optionRequests.id,
      option: optionRequests.option,
      status: optionRequests.status,
      callbackPhone: optionRequests.callbackPhone,
      createdAt: optionRequests.createdAt,
      cursorAt: sql<string>`to_char(${optionRequests.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      eventTitle: titleIn(locale),
      organizerName: organizers.name,
    })
    .from(optionRequests)
    .innerJoin(events, eq(events.id, optionRequests.eventId))
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .where(and(...conditions))
    .orderBy(desc(optionRequests.createdAt), desc(optionRequests.id))
    .limit(OPTIONS.queuePageSize + 1);
  const page = rows.slice(0, OPTIONS.queuePageSize);
  const last = page.at(-1);
  return {
    rows: page,
    next: rows.length > OPTIONS.queuePageSize && last ? { at: last.cursorAt, id: last.id } : null,
  };
}
export type OptionQueueRow = Awaited<ReturnType<typeof listOptionQueue>>["rows"][number];

/** One request as an administrator handles it: event, organizer, the request and its history. */
export async function getOptionRequestForAdmin(requestId: string, locale: Locale) {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  if (!z.uuid().safeParse(requestId).success) return null;
  const now = new Date();
  const { db } = await import("@/db");
  const [row] = await db
    .select({
      ...requestColumns,
      event: {
        id: events.id,
        slug: events.slug,
        title: titleIn(locale),
        status: events.status,
        startsAt: events.startsAt,
        timezone: events.timezone,
        registeredCount: events.registeredCount,
        capacity: events.capacity,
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
  const history = await historyOf([row.id]);
  return { request: row, history, now };
}
export type AdminOptionRequest = NonNullable<Awaited<ReturnType<typeof getOptionRequestForAdmin>>>;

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

/** The agency calls back within a day (`options.request.reassurance`). */
const CALL_BACK_MS = 24 * 60 * 60 * 1000;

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
        gt(events.startsAt, new Date(now.getTime() + CALL_BACK_MS)),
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
