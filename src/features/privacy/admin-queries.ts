import "server-only";

import { and, asc, count, eq, inArray, sql, type SQL } from "drizzle-orm";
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
import type { KeysetCursor } from "@/lib/keyset-cursor";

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
};

const cursorAt = sql<string>`to_char(${dataRequests.dueAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** The queue, earliest due first (overdue on top), keyset-paginated on (due_at, id). */
export async function listDataRequests(filters: DataRequestFilters, cursor: KeysetCursor | null) {
  const { db } = await adminDb();
  const conditions: SQL[] = [
    filters.status === "active"
      ? inArray(dataRequests.status, ["open", "in_progress"])
      : eq(dataRequests.status, filters.status),
  ];
  if (filters.kind) conditions.push(eq(dataRequests.kind, filters.kind));
  if (cursor)
    conditions.push(
      sql`(${dataRequests.dueAt}, ${dataRequests.id}) > (${cursor.at}::timestamptz, ${cursor.id}::uuid)`,
    );
  const rows = await db
    .select({
      id: dataRequests.id,
      kind: dataRequests.kind,
      status: dataRequests.status,
      channel: dataRequests.channel,
      manualReview: dataRequests.manualReview,
      dueAt: dataRequests.dueAt,
      createdAt: dataRequests.createdAt,
      email: user.email,
      cursorAt,
    })
    .from(dataRequests)
    .innerJoin(user, eq(user.id, dataRequests.userId))
    .where(and(...conditions))
    .orderBy(asc(dataRequests.dueAt), asc(dataRequests.id))
    .limit(PRIVACY.pageSize + 1);
  const page = rows.slice(0, PRIVACY.pageSize).map(({ email, ...row }) => ({
    ...row,
    email: isTombstoneEmail(email) ? null : email,
  }));
  const last = page.at(-1);
  return {
    rows: page,
    next: rows.length > PRIVACY.pageSize && last ? { at: last.cursorAt, id: last.id } : null,
  };
}
export type DataRequestRow = Awaited<ReturnType<typeof listDataRequests>>["rows"][number];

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
