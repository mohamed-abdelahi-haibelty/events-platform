import "server-only";

import { and, asc, desc, eq, gte, isNull, sql } from "drizzle-orm";

import type { Database, Transaction } from "@/db";
import { checkIns } from "@/db/schema/checkins";
import { events } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import {
  eventTitle,
  getRegistrantEvent,
  searchTerm,
  searchText,
} from "@/features/registrations/registrants";
import { hasOption } from "@/features/options/lib/has-option";
import { requireEventAccess, requireUser } from "@/lib/authz";
import { CHECKIN, type Locale } from "@/lib/config";

import { resolveToday, type CheckInDay } from "./lib/current-day";
import { listCheckInDays } from "./service";
import { listWalkInQuestions } from "./walk-in";

export type CheckInCounts = {
  /** Present on the selected day. */
  present: number;
  /** Confirmed registrations. */
  registered: number;
  /** Attendances over all days (a person present on two days counts twice). */
  total: number;
  /** Confirmed walk-in registrations. */
  walkIns: number;
};

export async function getCheckInCounts(
  db: Database | Transaction,
  eventId: string,
  dayId: string,
): Promise<CheckInCounts> {
  // A single-table select leaves columns unqualified: the subqueries name theirs.
  const [row] = await db
    .select({
      present: sql<number>`(select count(*)::int from "check_ins" c
        where c."event_day_id" = ${dayId} and c."removed_at" is null)`,
      total: sql<number>`(select count(*)::int from "check_ins" c
        inner join "event_days" d on d."id" = c."event_day_id"
        where d."event_id" = ${eventId} and c."removed_at" is null)`,
      registered: sql<number>`(count(*) filter (where ${registrations.status} = 'confirmed'))::int`,
      walkIns: sql<number>`(count(*) filter (where ${registrations.status} = 'confirmed' and ${registrations.source} = 'walk_in'))::int`,
    })
    .from(registrations)
    .where(eq(registrations.eventId, eventId));
  return {
    present: row?.present ?? 0,
    registered: row?.registered ?? 0,
    total: row?.total ?? 0,
    walkIns: row?.walkIns ?? 0,
  };
}

/** One search result: the consented name and phone, the status, today's check-in. */
export type CheckInCandidate = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  status: "confirmed" | "cancelled";
  source: "online" | "walk_in";
  /** When the person registered: tells namesakes apart. */
  registeredAt: Date;
  checkIn: { id: string; at: Date; method: "qr" | "manual" | "walk_in" } | null;
};

/**
 * Registrants of an event whose name or phone contains `q` (the trigram index on the
 * snapshot), confirmed first, with their check-in on `dayId`. Bounded to a short list;
 * `more` says that further registrants match.
 */
export async function searchCheckInCandidates(
  db: Database,
  { eventId, dayId, q }: { eventId: string; dayId: string; q: string },
): Promise<{ candidates: CheckInCandidate[]; more: boolean }> {
  const rows = await db
    .select({
      id: registrations.id,
      sharedProfile: registrations.sharedProfile,
      status: registrations.status,
      source: registrations.source,
      registeredAt: registrations.createdAt,
      checkInId: checkIns.id,
      checkedInAt: checkIns.checkedInAt,
      method: checkIns.method,
    })
    .from(registrations)
    .leftJoin(
      checkIns,
      and(
        eq(checkIns.registrationId, registrations.id),
        eq(checkIns.eventDayId, dayId),
        isNull(checkIns.removedAt),
      ),
    )
    .where(and(eq(registrations.eventId, eventId), sql`${searchText} like ${searchTerm(q)}`))
    .orderBy(asc(registrations.status), desc(registrations.createdAt), desc(registrations.id))
    .limit(CHECKIN.searchLimit + 1);
  const candidates = rows.slice(0, CHECKIN.searchLimit).map((row) => ({
    id: row.id,
    firstName: row.sharedProfile.first_name,
    lastName: row.sharedProfile.last_name,
    phone: row.sharedProfile.phone ?? null,
    status: row.status,
    source: row.source,
    registeredAt: row.registeredAt,
    checkIn:
      row.checkInId && row.checkedInAt && row.method
        ? { id: row.checkInId, at: row.checkedInAt, method: row.method }
        : null,
  }));
  return { candidates, more: rows.length > CHECKIN.searchLimit };
}

/** A usable search: trimmed, at least `CHECKIN.searchMinLength` characters, else none. */
export function normalizeCheckInQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const q = raw.trim().slice(0, CHECKIN.searchMaxLength);
  return q.length >= CHECKIN.searchMinLength ? q : null;
}

/**
 * The check-in screen of an event for its organizer: the days, the selected one (the
 * requested day, else today, else the nearest day: then any validation is a
 * correction), counters, the search results and the walk-in questions. Authorized on
 * every call; the clock is read after the session.
 */
export async function getCheckInScreen({
  eventId,
  dayId,
  q,
  locale,
  scanner = false,
}: {
  eventId: string;
  dayId: string | null;
  q: string | null;
  locale: Locale;
  scanner?: boolean;
}) {
  const permission = await requireEventAccess(eventId, scanner ? "scan" : "operate");
  if (!permission.ok) return null;
  const access = permission.value;
  const now = new Date();
  const { db } = await import("@/db");
  const event = await getRegistrantEvent(db, eventId, locale);
  if (!event || (scanner && (!hasOption(event, "qr_scan") || event.status !== "published")))
    return null;
  const days = await listCheckInDays(db, eventId);
  const today = resolveToday(days, event.timeZone, now);
  const todayDay = today.kind === "day" ? today.day : null;
  const selectedDay: CheckInDay | null =
    days.find((day) => day.id === dayId) ??
    todayDay ??
    (today.kind === "not_event_day" ? today.nearest : null);
  if (!selectedDay) return null;
  const [counts, search, questions] = await Promise.all([
    getCheckInCounts(db, eventId, selectedDay.id),
    q ? searchCheckInCandidates(db, { eventId, dayId: selectedDay.id, q }) : Promise.resolve(null),
    scanner ? Promise.resolve([]) : listWalkInQuestions(db, eventId),
  ]);
  return {
    event,
    days,
    selectedDay,
    todayDayId: todayDay?.id ?? null,
    /** The selected day is not today: validating there is an explicit correction. */
    override: selectedDay.id !== todayDay?.id,
    scanAgent: access.scanAgent,
    counts,
    q,
    candidates: search?.candidates ?? null,
    /** More registrants match than the list shows. */
    more: search?.more ?? false,
    questions,
    now,
    /** Only a published event takes check-ins and walk-ins. */
    isOpen: event.status === "published",
    userId: access.userId,
  };
}
export type CheckInScreen = NonNullable<Awaited<ReturnType<typeof getCheckInScreen>>>;

/** Published events with event-day access for a suspended organizer's status page. */
export async function listSuspendedOrganizerCheckInEvents(locale: Locale) {
  const actor = await requireUser();
  if (!actor.ok) return [];
  const { db } = await import("@/db");
  const yesterday = new Date(Date.now() - 86_400_000);
  return db
    .select({ id: events.id, title: eventTitle(locale) })
    .from(events)
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .where(
      and(
        eq(organizers.ownerUserId, actor.value.userId),
        eq(organizers.status, "suspended"),
        eq(events.status, "published"),
        gte(events.endsAt, yesterday),
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(CHECKIN.searchLimit);
}
