import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  isNull,
  sql,
  type SQL,
} from "drizzle-orm";

import { user } from "@/db/schema/auth";
import { eventClaims } from "@/db/schema/claims";
import { events, eventTranslations } from "@/db/schema/events";
import { requireAdmin } from "@/lib/authz";
import { ADMIN, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import { keysetPage, type KeysetCursor } from "@/lib/keyset-cursor";

import type { SeededListParams, SeededTab, SeededWhen } from "./lib/seeded-list";

// Administrator reads of events added by the platform. Each one authorizes on its own
// call and none is cached. Registrations appear as a count only (security-privacy.md).

async function adminDb() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  return db;
}

/** An event is past once it has ended. */
const timeCondition = (when: SeededWhen) =>
  when === "past" ? sql`${events.endsAt} < now()` : sql`${events.endsAt} >= now()`;

// The oldest claim waiting on an event: the one an administrator examines first.
function pendingClaim(db: Awaited<ReturnType<typeof adminDb>>) {
  return db
    .select({ id: eventClaims.id })
    .from(eventClaims)
    .where(and(eq(eventClaims.eventId, events.id), eq(eventClaims.status, "pending")))
    .orderBy(asc(eventClaims.createdAt), asc(eventClaims.id))
    .limit(1)
    .as("pending");
}

/**
 * One page of added events (the source line marks them, claimed or not): upcoming ones
 * soonest first, or past ones most recent first, optionally by part of a title in any
 * language. Keyset-paginated on (starts_at, id) in the page's direction.
 */
export async function listSeededEvents(params: SeededListParams, locale: Locale) {
  const db = await adminDb();
  const pending = pendingClaim(db);
  const translation = db
    .select({ title: eventTranslations.title })
    .from(eventTranslations)
    .where(eq(eventTranslations.eventId, events.id))
    .orderBy(
      sql`case when ${eventTranslations.locale} = ${locale} then 0 when ${eventTranslations.locale} = ${events.contentLocale} then 1 else 2 end`,
    )
    .limit(1)
    .as("translation");
  const tabCondition: Record<SeededTab, SQL | undefined> = {
    all: undefined,
    pending: isNotNull(pending.id),
    unclaimed: and(isNull(events.organizerId), isNull(pending.id)),
    claimed: isNotNull(events.organizerId),
  };
  // A claim can wait on an event that has ended: the claims queue shows them all.
  const past = params.tab !== "pending" && params.when === "past";
  const ascending = past === (params.back && params.cursor !== null);
  const conditions: (SQL | undefined)[] = [
    isNotNull(events.sourceLabel),
    tabCondition[params.tab],
    params.tab === "pending" ? undefined : timeCondition(params.when),
  ];
  if (params.q)
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(eventTranslations)
          .where(
            and(
              eq(eventTranslations.eventId, events.id),
              ilike(
                eventTranslations.title,
                `%${params.q.replace(/[\\%_]/g, (character) => `\\${character}`)}%`,
              ),
            ),
          ),
      ),
    );
  if (params.cursor)
    conditions.push(
      ascending
        ? sql`(${events.startsAt}, ${events.id}) > (${params.cursor.at}::timestamptz, ${params.cursor.id}::uuid)`
        : sql`(${events.startsAt}, ${events.id}) < (${params.cursor.at}::timestamptz, ${params.cursor.id}::uuid)`,
    );
  const rows = await db
    .select({
      id: events.id,
      title: translation.title,
      status: events.status,
      organizerId: events.organizerId,
      sourceLabel: events.sourceLabel,
      ctaMode: events.ctaMode,
      registeredCount: events.registeredCount,
      startsAt: events.startsAt,
      timezone: events.timezone,
      cityId: events.cityId,
      isOnline: events.isOnline,
      pendingClaimId: pending.id,
      endsAt: events.endsAt,
      cursorAt: sql<string>`to_char(${events.startsAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(events)
    .innerJoinLateral(translation, sql`true`)
    .leftJoinLateral(pending, sql`true`)
    .where(and(...conditions))
    .orderBy(
      ...(ascending
        ? [asc(events.startsAt), asc(events.id)]
        : [desc(events.startsAt), desc(events.id)]),
    )
    .limit(ADMIN.pageSize + 1);
  const page = keysetPage(rows, ADMIN.pageSize, params);
  const at = (row: (typeof rows)[number] | undefined): KeysetCursor | null =>
    row ? { at: row.cursorAt, id: row.id } : null;
  return {
    rows: page.rows.map((entry) => {
      const { cursorAt, ...row } = entry;
      void cursorAt;
      return row;
    }),
    previous: page.hasPrevious ? at(page.rows[0]) : null,
    next: page.hasNext ? at(page.rows.at(-1)) : null,
  };
}
export type SeededRow = Awaited<ReturnType<typeof listSeededEvents>>["rows"][number];

/**
 * What the team needs to know about one added event beside its editor: who added it and
 * when, its registrations (a count only) and the claim waiting on it.
 */
export async function getSeededFacts(eventId: string) {
  const db = await adminDb();
  const pending = pendingClaim(db);
  const [row] = await db
    .select({
      createdAt: events.createdAt,
      addedBy: user.name,
      registeredCount: events.registeredCount,
      pendingClaimId: pending.id,
    })
    .from(events)
    .leftJoin(user, eq(user.id, events.createdBy))
    .leftJoinLateral(pending, sql`true`)
    .where(and(eq(events.id, eventId), isNotNull(events.sourceLabel)))
    .limit(1);
  return row ?? null;
}

/** The added event that comes after this one by date, still the team's to manage. */
export async function getNextSeededEvent(event: { id: string; startsAt: Date }) {
  const db = await adminDb();
  const [next] = await db
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        isNotNull(events.sourceLabel),
        isNull(events.organizerId),
        timeCondition("upcoming"),
        inArray(events.status, ["draft", "published"]),
        sql`(${events.startsAt}, ${events.id}) > (${event.startsAt.toISOString()}::timestamptz, ${event.id}::uuid)`,
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(1);
  return next?.id ?? null;
}

/** What each tab lists for the chosen time (the claims queue: at any time), and the total. */
export async function countSeededEvents(
  when: SeededWhen,
): Promise<Record<SeededTab | "total", number>> {
  const db = await adminDb();
  const pending = pendingClaim(db);
  const time = timeCondition(when);
  const n = (condition: SQL) => sql<number>`count(*) filter (where ${condition})::int`;
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      all: n(time),
      pending: n(sql`${pending.id} is not null`),
      unclaimed: n(sql`${time} and ${events.organizerId} is null and ${pending.id} is null`),
      claimed: n(sql`${time} and ${events.organizerId} is not null`),
    })
    .from(events)
    .leftJoinLateral(pending, sql`true`)
    .where(isNotNull(events.sourceLabel));
  return row ?? { total: 0, all: 0, pending: 0, unclaimed: 0, claimed: 0 };
}
