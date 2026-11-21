import "server-only";

import { asc, eq, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";

import type { Database } from "@/db";
import { eventDays, events, eventTranslations } from "@/db/schema/events";
import { organizers } from "@/db/schema/organizers";
import { listQuestions } from "@/features/events/questions";
import { hasOption } from "@/features/options/lib/has-option";
import { requireEventAccess } from "@/lib/authz";
import { reportTag } from "@/lib/cache/tags";
import { REPORTS, type Locale } from "@/lib/config";

import {
  countAttendance,
  countByAge,
  countByCity,
  countByRegistrationDay,
  countByStatusAndSource,
  countChoiceAnswers,
} from "./aggregates";
import { shapeReport, type Report, type ReportAggregates } from "./lib/report";

/**
 * Authorizes the organizer of an event for its report: `manage` access to an event
 * that belongs to an organizer (the platform's own added events have no report owner).
 */
export async function authorizeReport(eventId: string) {
  const access = await requireEventAccess(eventId, "manage");
  if (!access.ok || access.value.organizerId === null) return null;
  return access.value;
}

/** The event as the report shows it: title in `locale`, organizer, days, paid flag. */
async function getReportEvent(db: Database, eventId: string, locale: Locale) {
  const [event] = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: sql<string>`(select ${eventTranslations.title} from ${eventTranslations}
        where ${eventTranslations.eventId} = ${events.id}
        order by case ${eventTranslations.locale} when ${locale} then 0 when 'fr' then 1 when 'en' then 2 else 3 end
        limit 1)`,
      status: events.status,
      contentLocale: events.contentLocale,
      timeZone: events.timezone,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      qrEnabled: events.qrEnabled,
      organizerName: organizers.name,
    })
    .from(events)
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event) return null;
  const days = await db
    .select({ id: eventDays.id, date: eventDays.dayDate })
    .from(eventDays)
    .where(eq(eventDays.eventId, eventId))
    .orderBy(asc(eventDays.dayDate));
  return { ...event, days };
}
export type ReportEvent = NonNullable<Awaited<ReturnType<typeof getReportEvent>>>;

/**
 * The event's aggregates, reused for `REPORTS.cacheSeconds` and expired by tag when
 * registrations or check-ins change (`refreshReport`). Called only after the caller
 * was authorized. Attendance is computed only when `withAttendance` (the paid option):
 * for a free event these numbers never leave the database.
 */
async function loadReportAggregates(
  eventId: string,
  timeZone: string,
  firstDay: string,
  withAttendance: boolean,
): Promise<ReportAggregates> {
  "use cache";
  cacheTag(reportTag(eventId));
  cacheLife({
    stale: REPORTS.cacheSeconds,
    revalidate: REPORTS.cacheSeconds,
    expire: REPORTS.cacheSeconds * 5,
  });
  const { db } = await import("@/db");
  const questions = await listQuestions(db, eventId);
  const asks = (field: string) =>
    questions.some((question) => question.kind === "profile" && question.profileField === field);
  const choiceIds = questions.flatMap((question) =>
    question.kind === "single_choice" || question.kind === "multiple_choice" ? [question.id] : [],
  );
  const [statusSource, byDay, answers, cities, ages, attendance] = await Promise.all([
    countByStatusAndSource(db, eventId),
    countByRegistrationDay(db, eventId, timeZone),
    countChoiceAnswers(db, eventId, choiceIds),
    asks("city") ? countByCity(db, eventId) : null,
    asks("birth_date") ? countByAge(db, eventId, firstDay) : null,
    withAttendance ? countAttendance(db, eventId, timeZone) : null,
  ]);
  return {
    questions,
    statusSource,
    byDay,
    options: answers.options,
    respondents: answers.respondents,
    cities:
      cities?.map((row) => ({
        cityId: row.cityId,
        name: row.slug ? { fr: row.fr ?? "", ar: row.ar ?? "", en: row.en ?? "" } : null,
        count: row.count,
      })) ?? null,
    ages,
    attendance,
  };
}

export type ReportView = {
  event: ReportEvent;
  /** The paid scanning option: attendance sections are included. */
  paid: boolean;
  report: Report;
  now: Date;
};

/**
 * The report of an event, for a caller already authorized through `authorizeReport`.
 * A free event's report has no attendance.
 */
export async function loadReportView(eventId: string, locale: Locale): Promise<ReportView | null> {
  const now = new Date();
  const { db } = await import("@/db");
  const event = await getReportEvent(db, eventId, locale);
  if (!event) return null;
  const paid = hasOption(event, "qr_scan");
  const firstDay = event.days[0]?.date ?? event.startsAt.toISOString().slice(0, 10);
  const raw = await loadReportAggregates(eventId, event.timeZone, firstDay, paid);
  const report = shapeReport(raw, {
    days: event.days,
    locale,
    contentLocale: event.contentLocale,
    topCities: REPORTS.topCities,
  });
  return { event, paid, report, now };
}

/**
 * The participation report of an event for its organizer, authorized on every call
 * (the clock is read after the session).
 */
export async function getReport(eventId: string, locale: Locale): Promise<ReportView | null> {
  if (!(await authorizeReport(eventId))) return null;
  return loadReportView(eventId, locale);
}
