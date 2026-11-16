import "server-only";

import { and, asc, desc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";

import { eventClaims } from "@/db/schema/claims";
import { events, eventTranslations } from "@/db/schema/events";
import { requireAdmin } from "@/lib/authz";
import { ADMIN, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";
import type { KeysetCursor } from "@/lib/keyset-cursor";

import type { SeededListParams, SeededTab } from "./lib/seeded-list";

// Administrator reads of events added by the platform. Each one authorizes on its own
// call and none is cached. Registrations appear as a count only (security-privacy.md).

async function adminDb() {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const { db } = await import("@/db");
  return db;
}

/** One page of added events (the source line marks them, claimed or not), newest first. */
export async function listSeededEvents(params: SeededListParams, locale: Locale) {
  const db = await adminDb();
  // The oldest claim waiting on the event: the one an administrator examines first.
  const pending = db
    .select({ id: eventClaims.id })
    .from(eventClaims)
    .where(and(eq(eventClaims.eventId, events.id), eq(eventClaims.status, "pending")))
    .orderBy(asc(eventClaims.createdAt), asc(eventClaims.id))
    .limit(1)
    .as("pending");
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
  const conditions: (SQL | undefined)[] = [isNotNull(events.sourceLabel), tabCondition[params.tab]];
  if (params.cursor)
    conditions.push(
      sql`(${events.createdAt}, ${events.id}) < (${params.cursor.at}::timestamptz, ${params.cursor.id}::uuid)`,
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
      cursorAt: sql<string>`to_char(${events.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(events)
    .innerJoinLateral(translation, sql`true`)
    .leftJoinLateral(pending, sql`true`)
    .where(and(...conditions))
    .orderBy(desc(events.createdAt), desc(events.id))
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
export type SeededRow = Awaited<ReturnType<typeof listSeededEvents>>["rows"][number];
