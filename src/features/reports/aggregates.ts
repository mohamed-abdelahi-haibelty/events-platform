import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";

import type { Database } from "@/db";
import { checkInDuplicates, checkIns } from "@/db/schema/checkins";
import { eventDays } from "@/db/schema/events";
import { registrations } from "@/db/schema/registrations";
import { cities } from "@/db/schema/taxonomy";
import type { CheckInMethod } from "@/features/checkin/lib/decide";

import type { HourCount } from "./lib/attendance";
import type { OptionCount, RespondentCount } from "./lib/breakdown";
import type { DayCount, StatusSourceCount } from "./lib/registrations";

/*
 * The report's aggregate queries. Postgres does every grouping; each query returns a
 * bounded number of groups (statuses, days, options, cities, ages, hours), never a
 * registration. Attendance counts only live check-ins of confirmed registrations, so a
 * removed check-in or a duplicate attempt never counts as presence.
 */

const confirmedOf = (eventId: string) =>
  and(eq(registrations.eventId, eventId), eq(registrations.status, "confirmed"));

export async function countByStatusAndSource(
  db: Database,
  eventId: string,
): Promise<StatusSourceCount[]> {
  return db
    .select({
      status: registrations.status,
      source: registrations.source,
      count: sql<number>`count(*)::int`,
    })
    .from(registrations)
    .where(eq(registrations.eventId, eventId))
    .groupBy(registrations.status, registrations.source);
}

/** Confirmed registrations by the calendar day (event time zone) they were made. */
export async function countByRegistrationDay(
  db: Database,
  eventId: string,
  timeZone: string,
): Promise<DayCount[]> {
  const day = sql<string>`to_char((${registrations.createdAt} at time zone ${timeZone})::date, 'YYYY-MM-DD')`;
  return (
    db
      .select({ date: day, count: sql<number>`count(*)::int` })
      .from(registrations)
      .where(confirmedOf(eventId))
      // By position: the zone is a bound parameter, so the expression would not match.
      .groupBy(sql`1`)
  );
}

/**
 * Per choice question: how many confirmed registrants picked each option, and how many
 * answered at all (one grouping-sets query). A single choice is stored as a string, a
 * multiple choice as an array; both are read as a list of option ids.
 */
export async function countChoiceAnswers(
  db: Database,
  eventId: string,
  questionIds: readonly string[],
): Promise<{ options: OptionCount[]; respondents: RespondentCount[] }> {
  if (!questionIds.length) return { options: [], respondents: [] };
  const ids = sql.join(
    questionIds.map((id) => sql`${id}`),
    sql`, `,
  );
  const rows = await db.execute<{ question_id: string; option_id: string | null; count: number }>(
    sql`select a.key as question_id, o.value as option_id, count(distinct ${registrations.id})::int as count
      from ${registrations}
      cross join lateral jsonb_each(${registrations.answers}) as a
      cross join lateral jsonb_array_elements_text(
        case jsonb_typeof(a.value) when 'array' then a.value else jsonb_build_array(a.value) end
      ) as o
      where ${registrations.eventId} = ${eventId} and ${registrations.status} = 'confirmed'
        and a.key in (${ids})
      group by grouping sets ((a.key, o.value), (a.key))`,
  );
  const options: OptionCount[] = [];
  const respondents: RespondentCount[] = [];
  for (const row of rows.rows) {
    if (row.option_id === null) respondents.push({ questionId: row.question_id, count: row.count });
    else options.push({ questionId: row.question_id, optionId: row.option_id, count: row.count });
  }
  return { options, respondents };
}

/** Confirmed registrants by shared city (null: not shared), with the city's names. */
export async function countByCity(db: Database, eventId: string) {
  const cityId = sql<string | null>`${registrations.sharedProfile} ->> 'city'`;
  return db
    .select({
      cityId,
      slug: cities.slug,
      fr: cities.nameFr,
      ar: cities.nameAr,
      en: cities.nameEn,
      count: sql<number>`count(*)::int`,
    })
    .from(registrations)
    .leftJoin(cities, sql`${cities.id}::text = ${cityId}`)
    .where(confirmedOf(eventId))
    .groupBy(cityId, cities.slug, cities.nameFr, cities.nameAr, cities.nameEn);
}

/** Confirmed registrants by age in whole years on `onDate` (null: birth date not shared). */
export async function countByAge(db: Database, eventId: string, onDate: string) {
  const age = sql<
    number | null
  >`date_part('year', age(${onDate}::date, (${registrations.sharedProfile} ->> 'birth_date')::date))::int`;
  return db
    .select({ age, count: sql<number>`count(*)::int` })
    .from(registrations)
    .where(confirmedOf(eventId))
    .groupBy(sql`1`);
}

export type AttendanceAggregates = {
  perDay: { dayId: string; count: number }[];
  unique: number;
  hourly: HourCount[];
  methods: { method: CheckInMethod; count: number }[];
  duplicates: number;
};

export async function countAttendance(
  db: Database,
  eventId: string,
  timeZone: string,
): Promise<AttendanceAggregates> {
  // Live check-ins of the event's confirmed registrations.
  const where = and(
    eq(eventDays.eventId, eventId),
    isNull(checkIns.removedAt),
    confirmedOf(eventId),
  );
  const joined = eq(registrations.id, checkIns.registrationId);
  const onDay = eq(eventDays.id, checkIns.eventDayId);
  const hour = sql<string>`to_char(date_trunc('hour', ${checkIns.checkedInAt} at time zone ${timeZone}), 'YYYY-MM-DD"T"HH24')`;
  const count = sql<number>`count(*)::int`;
  const [perDay, unique, hourly, methods, duplicates] = await Promise.all([
    db
      .select({ dayId: checkIns.eventDayId, count })
      .from(checkIns)
      .innerJoin(eventDays, onDay)
      .innerJoin(registrations, joined)
      .where(where)
      .groupBy(checkIns.eventDayId),
    db
      .select({ count: sql<number>`count(distinct ${checkIns.registrationId})::int` })
      .from(checkIns)
      .innerJoin(eventDays, onDay)
      .innerJoin(registrations, joined)
      .where(where),
    db
      .select({ dayId: checkIns.eventDayId, hour, count })
      .from(checkIns)
      .innerJoin(eventDays, onDay)
      .innerJoin(registrations, joined)
      .where(where)
      .groupBy(sql`1, 2`),
    db
      .select({ method: checkIns.method, count })
      .from(checkIns)
      .innerJoin(eventDays, onDay)
      .innerJoin(registrations, joined)
      .where(where)
      .groupBy(checkIns.method),
    db
      .select({ count })
      .from(checkInDuplicates)
      .innerJoin(eventDays, eq(eventDays.id, checkInDuplicates.eventDayId))
      .where(eq(eventDays.eventId, eventId)),
  ]);
  return {
    perDay,
    unique: unique[0]?.count ?? 0,
    hourly,
    methods,
    duplicates: duplicates[0]?.count ?? 0,
  };
}
