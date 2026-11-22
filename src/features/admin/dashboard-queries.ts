import "server-only";

import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  sql,
  type SQL,
} from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import type { Database } from "@/db";
import { appMeta } from "@/db/schema/app-meta";
import { user } from "@/db/schema/auth";
import { checkInDuplicates, checkIns } from "@/db/schema/checkins";
import { dataRequests } from "@/db/schema/data-requests";
import { emailDailyUsage, emailOutbox } from "@/db/schema/email";
import { events } from "@/db/schema/events";
import { optionRequests } from "@/db/schema/options";
import { organizers } from "@/db/schema/organizers";
import { registrations } from "@/db/schema/registrations";
import { cities, domains, eventTypes } from "@/db/schema/taxonomy";
import { listEventTitles } from "@/features/events/event-titles";
import { localizedName } from "@/features/taxonomy/lib/names";
import { countAdminQueues } from "@/lib/admin/queues";
import { requireAdmin } from "@/lib/authz";
import { adminStatsTag } from "@/lib/cache/tags";
import { parseCronRun, CRON_RUN_KEY } from "@/lib/cron/last-run";
import { DASHBOARD, DEFAULT_TIME_ZONE, type DashboardPeriod, type Locale } from "@/lib/config";
import { AppError } from "@/lib/errors/app-error";

import { averageAttendanceRate } from "./lib/attendance-rate";
import { dateSeries, weekStart, type SeriesPoint } from "./lib/series";

// Aggregates only: every read below returns counts, taxonomy names or public event
// titles. No person (name, e-mail, phone) is selected for the overview.

const DAY_MS = 86_400_000;
const TZ = DEFAULT_TIME_ZONE;

/** The period's lower bound, or null for "all". */
export function periodStart(period: DashboardPeriod, now: Date): Date | null {
  return period === "all" ? null : new Date(now.getTime() - Number(period) * DAY_MS);
}

const localDay = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, dateStyle: "short" }).format(at);

const since = (column: SQL | Parameters<typeof gte>[0], from: Date | null) =>
  from ? gte(column as Parameters<typeof gte>[0], from) : undefined;

async function eventCounts(db: Database, now: Date, from: Date | null) {
  const [byStatus, [timing]] = await Promise.all([
    db
      .select({ status: events.status, count: sql<number>`count(*)::int` })
      .from(events)
      .groupBy(events.status),
    db
      .select({
        upcoming: sql<number>`count(*) filter (where ${events.endsAt} > ${now})::int`,
        past: sql<number>`count(*) filter (where ${events.endsAt} <= ${now})::int`,
        publishedInPeriod: from
          ? sql<number>`count(*) filter (where ${events.publishedAt} >= ${from})::int`
          : sql<number>`count(*) filter (where ${events.publishedAt} is not null)::int`,
      })
      .from(events)
      .where(eq(events.status, "published")),
  ]);
  return {
    byStatus: Object.fromEntries(byStatus.map((row) => [row.status, row.count])) as Partial<
      Record<(typeof byStatus)[number]["status"], number>
    >,
    upcoming: timing?.upcoming ?? 0,
    past: timing?.past ?? 0,
    publishedInPeriod: timing?.publishedInPeriod ?? 0,
  };
}

async function accountCounts(db: Database, from: Date | null) {
  const [[accounts], byStatus] = await Promise.all([
    db
      .select({
        // Participants: accounts with a completed profile (an erased account loses it).
        participants: sql<number>`count(*) filter (where ${user.profileCompletedAt} is not null)::int`,
        newInPeriod: from
          ? sql<number>`count(*) filter (where ${user.createdAt} >= (${from}::timestamptz at time zone 'UTC'))::int`
          : sql<number>`count(*)::int`,
      })
      .from(user),
    db
      .select({ status: organizers.status, count: sql<number>`count(*)::int` })
      .from(organizers)
      .where(inArray(organizers.status, ["approved", "pending"]))
      .groupBy(organizers.status),
  ]);
  const organizer = (status: string) => byStatus.find((row) => row.status === status)?.count ?? 0;
  return {
    participants: accounts?.participants ?? 0,
    newInPeriod: accounts?.newInPeriod ?? 0,
    organizersApproved: organizer("approved"),
    organizersPending: organizer("pending"),
  };
}

async function registrationCounts(db: Database, from: Date | null) {
  const [[confirmed], [cancelled], [present], [duplicates]] = await Promise.all([
    db
      .select({ value: count() })
      .from(registrations)
      .where(and(eq(registrations.status, "confirmed"), since(registrations.createdAt, from))),
    db
      .select({ value: count() })
      .from(registrations)
      .where(and(eq(registrations.status, "cancelled"), since(registrations.cancelledAt, from))),
    db
      .select({ value: count() })
      .from(checkIns)
      .where(and(isNull(checkIns.removedAt), since(checkIns.checkedInAt, from))),
    db
      .select({ value: count() })
      .from(checkInDuplicates)
      .where(since(checkInDuplicates.checkedInAt, from)),
  ]);
  return {
    confirmed: confirmed?.value ?? 0,
    cancelled: cancelled?.value ?? 0,
    checkIns: present?.value ?? 0,
    duplicateScans: duplicates?.value ?? 0,
  };
}

/**
 * Per ended event that recorded attendance: confirmed registrations checked in at least
 * once (`present`) and confirmed registrations. Events with no check-in never appear.
 */
async function endedEventAttendance(db: Database, now: Date, from: Date | null) {
  const rows = await db.execute<{ present: number; confirmed: number }>(sql`
    select p.present, (
      select count(*)::int from ${registrations} r
      where r.event_id = p.event_id and r.status = 'confirmed'
    ) as confirmed
    from (
      select r.event_id, count(distinct c.registration_id)::int as present, max(e.ends_at) as ended
      from ${checkIns} c
      join ${registrations} r on r.id = c.registration_id and r.status = 'confirmed'
      join ${events} e on e.id = r.event_id
      where c.removed_at is null and e.status <> 'cancelled' and e.ends_at <= ${now}
        ${from ? sql`and e.ends_at >= ${from}` : sql``}
      group by r.event_id
    ) p
    order by p.ended desc
    limit ${DASHBOARD.attendanceEvents}
  `);
  return averageAttendanceRate(rows.rows);
}

async function trends(db: Database, now: Date, from: Date | null) {
  const trendFrom = from ?? new Date(now.getTime() - DASHBOARD.trendDays * DAY_MS);
  const weeksFrom = from ?? new Date(now.getTime() - DASHBOARD.trendWeeks * 7 * DAY_MS);
  const day = (column: SQL) =>
    sql<string>`to_char((${column} at time zone ${TZ})::date, 'YYYY-MM-DD')`;
  const [registered, accounts, published] = await Promise.all([
    db
      .select({ date: day(sql`${registrations.createdAt}`), count: sql<number>`count(*)::int` })
      .from(registrations)
      .where(gte(registrations.createdAt, trendFrom))
      .groupBy(sql`1`),
    db
      .select({
        date: day(sql`(${user.createdAt} at time zone 'UTC')`),
        count: sql<number>`count(*)::int`,
      })
      .from(user)
      .where(sql`${user.createdAt} >= (${trendFrom}::timestamptz at time zone 'UTC')`)
      .groupBy(sql`1`),
    db
      .select({
        date: sql<string>`to_char(date_trunc('week', ${events.publishedAt} at time zone ${TZ}), 'YYYY-MM-DD')`,
        count: sql<number>`count(*)::int`,
      })
      .from(events)
      .where(and(isNotNull(events.publishedAt), gte(events.publishedAt, weeksFrom)))
      .groupBy(sql`1`),
  ]);
  const today = localDay(now);
  return {
    registrationsPerDay: dateSeries(registered, localDay(trendFrom), today, 1),
    accountsPerDay: dateSeries(accounts, localDay(trendFrom), today, 1),
    publishedPerWeek: dateSeries(published, weekStart(localDay(weeksFrom)), today, 7),
  };
}

type Breakdown = { items: { key: string; name: string | null; count: number }[]; other: number };

/** Published events by city, domain and type: the top names, the rest summed. */
async function breakdowns(db: Database, locale: Locale) {
  const by = async (
    column: typeof events.cityId | typeof events.domainId | typeof events.eventTypeId,
    table: typeof cities | typeof domains | typeof eventTypes,
  ): Promise<Breakdown> => {
    const rows = await db
      .select({
        id: column,
        slug: table.slug,
        fr: table.nameFr,
        ar: table.nameAr,
        en: table.nameEn,
        count: sql<number>`count(*)::int`,
      })
      .from(events)
      .leftJoin(table, eq(table.id, column))
      .where(eq(events.status, "published"))
      .groupBy(column, table.slug, table.nameFr, table.nameAr, table.nameEn)
      .orderBy(desc(sql`count(*)`))
      .limit(DASHBOARD.breakdownTop + 1);
    const [{ total } = { total: 0 }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(events)
      .where(eq(events.status, "published"));
    const items = rows.slice(0, DASHBOARD.breakdownTop).map((row) => ({
      key: row.id ?? "none",
      name: row.slug
        ? localizedName(
            { slug: row.slug, names: { fr: row.fr ?? "", ar: row.ar ?? "", en: row.en ?? "" } },
            locale,
          )
        : null,
      count: row.count,
    }));
    return { items, other: total - items.reduce((sum, item) => sum + item.count, 0) };
  };
  const [city, domain, type] = await Promise.all([
    by(events.cityId, cities),
    by(events.domainId, domains),
    by(events.eventTypeId, eventTypes),
  ]);
  return { city, domain, type };
}

/** Events with the most confirmed registrations made in the period: titles and counts only. */
async function topEvents(db: Database, from: Date | null, locale: Locale) {
  const rows = await db
    .select({ eventId: registrations.eventId, count: sql<number>`count(*)::int` })
    .from(registrations)
    .where(and(eq(registrations.status, "confirmed"), since(registrations.createdAt, from)))
    .groupBy(registrations.eventId)
    .orderBy(desc(sql`count(*)`), registrations.eventId)
    .limit(DASHBOARD.topEvents);
  const titles = await listEventTitles(
    rows.map((row) => row.eventId),
    locale,
  );
  return rows.map((row) => ({
    eventId: row.eventId,
    title: titles.get(row.eventId) ?? "",
    count: row.count,
  }));
}

async function operations(db: Database, now: Date) {
  const today = now.toISOString().slice(0, 10);
  const [[sent], [queued], [active], [cron]] = await Promise.all([
    db
      .select({ value: emailDailyUsage.sentCount })
      .from(emailDailyUsage)
      .where(eq(emailDailyUsage.day, today)),
    db
      .select({
        value: count(),
        oldest: sql<string | null>`min(${emailOutbox.createdAt})`,
      })
      .from(emailOutbox)
      .where(eq(emailOutbox.status, "queued")),
    db.select({ value: count() }).from(optionRequests).where(eq(optionRequests.status, "active")),
    db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, CRON_RUN_KEY)),
  ]);
  const oldest = queued?.oldest ? new Date(queued.oldest) : null;
  return {
    emailSentToday: sent?.value ?? 0,
    emailQueued: queued?.value ?? 0,
    oldestQueuedMinutes: oldest
      ? Math.max(0, Math.floor((now.getTime() - oldest.getTime()) / 60_000))
      : null,
    optionsActive: active?.value ?? 0,
    lastCronRun: parseCronRun(cron?.value ?? null),
  };
}

async function overdueDataRequests(db: Database, now: Date) {
  const [row] = await db
    .select({ value: count() })
    .from(dataRequests)
    .where(
      and(inArray(dataRequests.status, ["open", "in_progress"]), lte(dataRequests.dueAt, now)),
    );
  return row?.value ?? 0;
}

/** Everything on the overview, computed together. Exported for the integration test. */
export async function computeDashboardStats(
  db: Database,
  period: DashboardPeriod,
  now: Date,
  locale: Locale,
) {
  const from = periodStart(period, now);
  const [eventStats, accounts, activity, attendance, series, byCategory, top, ops, overdue] =
    await Promise.all([
      eventCounts(db, now, from),
      accountCounts(db, from),
      registrationCounts(db, from),
      endedEventAttendance(db, now, from),
      trends(db, now, from),
      breakdowns(db, locale),
      topEvents(db, from, locale),
      operations(db, now),
      overdueDataRequests(db, now),
    ]);
  return {
    period,
    computedAt: now.toISOString(),
    events: eventStats,
    accounts,
    registrations: { confirmed: activity.confirmed, cancelled: activity.cancelled },
    attendance: { checkIns: activity.checkIns, ...attendance },
    trends: series,
    breakdowns: byCategory,
    topEvents: top,
    operations: { ...ops, duplicateScans: activity.duplicateScans },
    dataRequestsOverdue: overdue,
  };
}
export type DashboardStats = Awaited<ReturnType<typeof computeDashboardStats>>;
export type DashboardSeries = SeriesPoint[];

/** Shared by every administrator for five minutes: aggregates, no per-user data. */
async function loadDashboardStats(period: DashboardPeriod, nowIso: string, locale: Locale) {
  "use cache";
  cacheTag(adminStatsTag());
  cacheLife({
    stale: DASHBOARD.cacheSeconds,
    revalidate: DASHBOARD.cacheSeconds,
    expire: DASHBOARD.cacheSeconds * 2,
  });
  const { db } = await import("@/db");
  return computeDashboardStats(db, period, new Date(nowIso), locale);
}

/**
 * The overview for an administrator. The clock is rounded to five minutes so every
 * administrator in that window shares one computation; queues are read live.
 */
export async function getAdminDashboard(period: DashboardPeriod, locale: Locale) {
  const actor = await requireAdmin();
  if (!actor.ok) throw new AppError(actor.code);
  const bucket = DASHBOARD.cacheSeconds * 1000;
  const now = new Date(Math.floor(Date.now() / bucket) * bucket);
  const { db } = await import("@/db");
  const [stats, queues] = await Promise.all([
    loadDashboardStats(period, now.toISOString(), locale),
    countAdminQueues(db),
  ]);
  return { stats, queues };
}
