import "server-only";

import { and, asc, count, desc, eq, ilike, inArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { user } from "@/db/schema/auth";
import { dataRequests } from "@/db/schema/data-requests";
import { events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { cities } from "@/db/schema/taxonomy";
import { userInterests } from "@/db/schema/user-interests";
import { listAuditTimeline } from "@/features/admin/queries";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/authz";
import { LOCALES, PRIVACY, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { keysetPage, type KeysetCursor } from "@/lib/keyset-cursor";

import { isTombstoneEmail } from "./lib/erasure";
import type { DataRequestKind, DataRequestStatus } from "./lib/requests";

// Data boundary: an administrator reads the requesting person's own data only (their
// account and their own registrations), never an organizer's registrant list, and
// every opening of that data is written to the audit log.

async function adminDb() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  return { db, adminId: actor.value.userId };
}

/** `active` (the default): open and in progress. */
export type DataRequestFilters = {
  kind: DataRequestKind | null;
  status: DataRequestStatus | "active";
  /** Part of the account's e-mail address. */
  search: string | null;
};

const iso = (column: SQL | typeof dataRequests.dueAt) =>
  sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
// Closed requests always carry `closed_at` (a check constraint); coalesce keeps the type.
const closedAtKey = sql`coalesce(${dataRequests.closedAt}, ${dataRequests.dueAt})`;

/**
 * The queue, earliest due first (overdue on top), keyset-paginated on (due_at, id).
 * Closed requests read the other way: most recently closed first, on (closed_at, id).
 */
export async function listDataRequests(
  filters: DataRequestFilters,
  cursor: KeysetCursor | null,
  /** Read the page before `cursor` instead of the one after it. */
  back = false,
) {
  const { db } = await adminDb();
  const closedView = filters.status === "closed";
  const ascending = closedView === (back && cursor !== null);
  const cursorAt = closedView ? iso(closedAtKey) : iso(dataRequests.dueAt);
  const conditions: SQL[] = [
    filters.status === "active"
      ? inArray(dataRequests.status, ["open", "in_progress"])
      : eq(dataRequests.status, filters.status),
  ];
  if (filters.kind) conditions.push(eq(dataRequests.kind, filters.kind));
  if (filters.search)
    conditions.push(
      ilike(user.email, `%${filters.search.replace(/[\\%_]/g, (character) => `\\${character}`)}%`),
    );
  const key = closedView ? closedAtKey : dataRequests.dueAt;
  if (cursor)
    conditions.push(
      ascending
        ? sql`(${key}, ${dataRequests.id}) > (${cursor.at}::timestamptz, ${cursor.id}::uuid)`
        : sql`(${key}, ${dataRequests.id}) < (${cursor.at}::timestamptz, ${cursor.id}::uuid)`,
    );
  const rows = await db
    .select({
      id: dataRequests.id,
      kind: dataRequests.kind,
      status: dataRequests.status,
      channel: dataRequests.channel,
      manualReview: dataRequests.manualReview,
      dueAt: dataRequests.dueAt,
      closedAt: dataRequests.closedAt,
      createdAt: dataRequests.createdAt,
      email: user.email,
      cursorAt,
    })
    .from(dataRequests)
    .innerJoin(user, eq(user.id, dataRequests.userId))
    .where(and(...conditions))
    .orderBy(...(ascending ? [asc(key), asc(dataRequests.id)] : [desc(key), desc(dataRequests.id)]))
    .limit(PRIVACY.pageSize + 1);
  const page = keysetPage(rows, PRIVACY.pageSize, { cursor, back });
  const at = (row: (typeof rows)[number] | undefined) =>
    row ? { at: row.cursorAt, id: row.id } : null;
  return {
    rows: page.rows.map(({ email, ...row }) => ({
      ...row,
      email: isTombstoneEmail(email) ? null : email,
    })),
    previous: page.hasPrevious ? at(page.rows[0]) : null,
    next: page.hasNext ? at(page.rows.at(-1)) : null,
  };
}
export type DataRequestRow = Awaited<ReturnType<typeof listDataRequests>>["rows"][number];

/** The queue at a glance: what is late, due soon or waiting on a decision (one query). */
export async function countDataRequests() {
  const { db } = await adminDb();
  const active = sql`${dataRequests.status} <> 'closed'`;
  const n = (condition: SQL) => sql<number>`count(*) filter (where ${condition})::int`;
  const [row] = await db
    .select({
      active: n(active),
      open: n(sql`${dataRequests.status} = 'open'`),
      inProgress: n(sql`${dataRequests.status} = 'in_progress'`),
      overdue: n(sql`${active} and ${dataRequests.dueAt} < now()`),
      dueSoon: n(
        sql`${active} and ${dataRequests.dueAt} >= now() and ${dataRequests.dueAt} <= now() + make_interval(days => ${PRIVACY.dueSoonDays})`,
      ),
      manual: n(sql`${active} and ${dataRequests.manualReview}`),
      closed: n(sql`${dataRequests.status} = 'closed'`),
      access: n(sql`${active} and ${dataRequests.kind} = 'access'`),
      rectification: n(sql`${active} and ${dataRequests.kind} = 'rectification'`),
      deletion: n(sql`${active} and ${dataRequests.kind} = 'deletion'`),
    })
    .from(dataRequests);
  const zero = { active: 0, open: 0, inProgress: 0, overdue: 0, dueSoon: 0, manual: 0, closed: 0 };
  const { access, rectification, deletion, ...totals } = row ?? {
    ...zero,
    access: 0,
    rectification: 0,
    deletion: 0,
  };
  return {
    ...totals,
    kinds: { access, rectification, deletion } satisfies Record<DataRequestKind, number>,
  };
}

/** Event titles in `locale`, else the event's language, else any (one bounded query). */
async function titlesOf(eventIds: readonly string[], locale: Locale) {
  const ids = [...new Set(eventIds)];
  if (ids.length === 0) return new Map<string, string>();
  const { db } = await import("@/db");
  const rows = await db
    .select({
      eventId: eventTranslations.eventId,
      locale: eventTranslations.locale,
      title: eventTranslations.title,
      contentLocale: events.contentLocale,
    })
    .from(eventTranslations)
    .innerJoin(events, eq(events.id, eventTranslations.eventId))
    .where(inArray(eventTranslations.eventId, ids))
    .limit(ids.length * LOCALES.length);
  const rank = (row: (typeof rows)[number]) =>
    row.locale === locale ? 0 : row.locale === row.contentLocale ? 1 : 2;
  const best = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const current = best.get(row.eventId);
    if (!current || rank(row) < rank(current)) best.set(row.eventId, row);
  }
  return new Map([...best].map(([id, row]) => [id, row.title]));
}

/**
 * One request and the requesting person's own data (profile, counts and, for a
 * correction, their registrations as sent to organizers). Opening it is audited.
 */
export async function getDataRequestForAdmin(id: string, locale: Locale) {
  if (!z.uuid().safeParse(id).success) return null;
  const { db, adminId } = await adminDb();
  const now = new Date();
  const [request] = await db
    .select({
      id: dataRequests.id,
      userId: dataRequests.userId,
      kind: dataRequests.kind,
      status: dataRequests.status,
      channel: dataRequests.channel,
      details: dataRequests.details,
      manualReview: dataRequests.manualReview,
      dueAt: dataRequests.dueAt,
      createdAt: dataRequests.createdAt,
      closedAt: dataRequests.closedAt,
      resolutionNote: dataRequests.resolutionNote,
    })
    .from(dataRequests)
    .where(eq(dataRequests.id, id))
    .limit(1);
  if (!request) return null;

  const [person] = await db
    .select({
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      birthDate: user.birthDate,
      locale: user.locale,
      createdAt: user.createdAt,
      cityFr: cities.nameFr,
      cityAr: cities.nameAr,
      cityEn: cities.nameEn,
    })
    .from(user)
    .leftJoin(cities, sql`${cities.id}::text = ${user.cityId}`)
    .where(eq(user.id, request.userId))
    .limit(1);
  if (!person) return null;
  const [counts] = await db
    .select({
      registrations: count(),
      upcoming: sql<number>`count(*) filter (where ${events.endsAt} > ${now} and ${registrations.status} = 'confirmed')::int`,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(eq(registrations.userId, request.userId));
  const [interests] = await db
    .select({ value: count() })
    .from(userInterests)
    .where(eq(userInterests.userId, request.userId));
  const [owned] = await db
    .select({
      organizers: sql<number>`count(distinct ${organizers.id})::int`,
      upcomingEvents: sql<number>`count(${events.id}) filter (where ${events.endsAt} > ${now} and ${events.status} in ('draft', 'submitted', 'published'))::int`,
    })
    .from(organizers)
    .leftJoin(events, eq(events.organizerId, organizers.id))
    .where(eq(organizers.ownerUserId, request.userId));

  const sent =
    request.kind === "rectification" && request.status !== "closed"
      ? await db
          .select({
            id: registrations.id,
            eventId: registrations.eventId,
            status: registrations.status,
            sharedProfile: registrations.sharedProfile,
            startsAt: events.startsAt,
            timeZone: events.timezone,
          })
          .from(registrations)
          .innerJoin(events, eq(events.id, registrations.eventId))
          .where(eq(registrations.userId, request.userId))
          .orderBy(sql`${events.startsAt} desc`, asc(registrations.id))
          .limit(PRIVACY.rectificationRegistrations)
      : [];
  const titles = await titlesOf(
    sent.map((row) => row.eventId),
    locale,
  );

  await db.transaction((tx) =>
    writeAudit(tx, {
      actorId: adminId,
      actorRole: "admin",
      action: "data_request.data_viewed",
      entityType: "data_request",
      entityId: request.id,
      metadata: { relatedId: request.userId },
    }),
  );
  const cityNames = { fr: person.cityFr, ar: person.cityAr, en: person.cityEn };
  return {
    request,
    person: {
      erased: isTombstoneEmail(person.email),
      email: person.email,
      firstName: person.firstName,
      lastName: person.lastName,
      phone: person.phone,
      birthDate: person.birthDate,
      city: cityNames[locale] ?? cityNames.fr ?? null,
      locale: person.locale,
      createdAt: person.createdAt,
      registrations: counts?.registrations ?? 0,
      upcomingRegistrations: counts?.upcoming ?? 0,
      interests: interests?.value ?? 0,
      organizers: owned?.organizers ?? 0,
      organizerUpcomingEvents: owned?.upcomingEvents ?? 0,
    },
    registrations: sent.map((row) => ({ ...row, title: titles.get(row.eventId) ?? "" })),
    history: await listAuditTimeline("data_request", request.id),
  };
}
export type AdminDataRequest = NonNullable<Awaited<ReturnType<typeof getDataRequestForAdmin>>>;
