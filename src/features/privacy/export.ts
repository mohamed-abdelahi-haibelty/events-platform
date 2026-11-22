import "server-only";

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";

import type { Database } from "@/db";
import { user } from "@/db/schema/auth";
import { checkIns } from "@/db/schema/checkins";
import { dataRequests } from "@/db/schema/data-requests";
import { eventDays, events, eventTranslations } from "@/db/schema/events";
import { notificationPreferences, pushSubscriptions } from "@/db/schema/notifications";
import { eventQuestions } from "@/db/schema/questions";
import type { RegistrationAnswers, SharedProfile } from "@/db/schema/registrations";
import { registrations } from "@/db/schema/registrations";
import { cities, domains } from "@/db/schema/taxonomy";
import { userInterests } from "@/db/schema/user-interests";
import { questionText } from "@/features/registrations/lib/questions";
import { requireUser } from "@/lib/authz";
import { LOCALES, PRIVACY, type Locale } from "@/lib/config";
import { serverEnv } from "@/lib/env";
import { fail, ok, type Result } from "@/lib/errors/result";
import { getAppFormatter } from "@/lib/i18n/format";

import { getDataRequestLabels } from "./components/privacy-labels";
import { DOWNLOAD_PROOF_COOKIE, verifyDownloadProof } from "./lib/download-proof";

export type ExportFormat = "json" | "html";

type Names = Record<Locale, string>;
const pick = (names: Names, locale: Locale) =>
  [locale, "fr", "en", "ar"].map((code) => names[code as Locale].trim()).find(Boolean) ?? "";

/** The account, its interests, settings and requests: small and bounded. */
async function readAccount(db: Database, userId: string) {
  const [profile] = await db
    .select({
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      firstName: user.firstName,
      lastName: user.lastName,
      birthDate: user.birthDate,
      phone: user.phone,
      cityId: user.cityId,
      locale: user.locale,
      remindersEnabled: user.remindersEnabled,
      createdAt: user.createdAt,
      profileCompletedAt: user.profileCompletedAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!profile) return null;
  const locale = profile.locale;
  const [city] = profile.cityId
    ? await db
        .select({ fr: cities.nameFr, ar: cities.nameAr, en: cities.nameEn })
        .from(cities)
        .where(sql`${cities.id}::text = ${profile.cityId}`)
        .limit(1)
    : [];
  const interests = await db
    .select({ fr: domains.nameFr, ar: domains.nameAr, en: domains.nameEn })
    .from(userInterests)
    .innerJoin(domains, eq(domains.id, userInterests.domainId))
    .where(eq(userInterests.userId, userId))
    .orderBy(asc(domains.position), asc(domains.id))
    .limit(100);
  const [notifications] = await db
    .select({
      eventDay: notificationPreferences.eventDay,
      eventUpdates: notificationPreferences.eventUpdates,
      cardUpdated: notificationPreferences.cardUpdated,
      forYou: notificationPreferences.forYou,
      quietStart: notificationPreferences.quietStart,
      quietEnd: notificationPreferences.quietEnd,
    })
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId))
    .limit(1);
  const devices = await db
    .select({ label: pushSubscriptions.userAgentLabel, since: pushSubscriptions.createdAt })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), isNull(pushSubscriptions.revokedAt)))
    .orderBy(asc(pushSubscriptions.createdAt))
    .limit(50);
  const requests = await db
    .select({
      kind: dataRequests.kind,
      status: dataRequests.status,
      channel: dataRequests.channel,
      details: dataRequests.details,
      createdAt: dataRequests.createdAt,
      dueAt: dataRequests.dueAt,
      closedAt: dataRequests.closedAt,
      resolutionNote: dataRequests.resolutionNote,
    })
    .from(dataRequests)
    .where(eq(dataRequests.userId, userId))
    .orderBy(asc(dataRequests.createdAt), asc(dataRequests.id))
    .limit(200);
  return {
    locale,
    profile: {
      name: profile.name,
      email: profile.email,
      emailVerified: profile.emailVerified,
      firstName: profile.firstName,
      lastName: profile.lastName,
      birthDate: profile.birthDate,
      phone: profile.phone,
      city: city ? pick(city, locale) : null,
      language: profile.locale,
      createdAt: profile.createdAt.toISOString(),
      profileCompletedAt: profile.profileCompletedAt?.toISOString() ?? null,
    },
    interests: interests.map((names) => pick(names, locale)),
    preferences: {
      remindersByEmail: profile.remindersEnabled,
      notifications: notifications ?? null,
      pushDevices: devices.map((device) => ({
        label: device.label,
        since: device.since.toISOString(),
      })),
    },
    requests: requests.map((request) => ({
      ...request,
      createdAt: request.createdAt.toISOString(),
      dueAt: request.dueAt.toISOString(),
      closedAt: request.closedAt?.toISOString() ?? null,
    })),
  };
}
type Account = NonNullable<Awaited<ReturnType<typeof readAccount>>>;

export type ExportedRegistration = {
  event: { title: string; startsAt: string; endsAt: string; timeZone: string };
  status: "confirmed" | "cancelled";
  source: "online" | "walk_in";
  registeredAt: string;
  cancelledAt: string | null;
  consent: { policyVersion: string | null; consentedAt: string | null };
  sharedWithOrganizer: SharedProfile;
  answers: { question: string; answer: string }[];
  attendance: { day: string; checkedInAt: string; method: string }[];
};

/** Event titles in `locale`, else the event's language, else any. */
async function titlesOf(db: Database, eventIds: string[], locale: Locale) {
  if (eventIds.length === 0) return new Map<string, string>();
  const rows = await db
    .select({
      eventId: eventTranslations.eventId,
      locale: eventTranslations.locale,
      title: eventTranslations.title,
      contentLocale: events.contentLocale,
    })
    .from(eventTranslations)
    .innerJoin(events, eq(events.id, eventTranslations.eventId))
    .where(inArray(eventTranslations.eventId, eventIds))
    .limit(eventIds.length * LOCALES.length);
  const rank = (row: (typeof rows)[number]) =>
    row.locale === locale ? 0 : row.locale === row.contentLocale ? 1 : 2;
  const best = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const current = best.get(row.eventId);
    if (!current || rank(row) < rank(current)) best.set(row.eventId, row);
  }
  return new Map([...best].map(([id, row]) => [id, row.title]));
}

/** One page of the account's registrations, with answers and attendance resolved. */
async function readRegistrations(
  db: Database,
  userId: string,
  locale: Locale,
  after: { at: string; id: string } | null,
) {
  const rows = await db
    .select({
      id: registrations.id,
      eventId: registrations.eventId,
      status: registrations.status,
      source: registrations.source,
      sharedProfile: registrations.sharedProfile,
      answers: registrations.answers,
      consentPolicyVersion: registrations.consentPolicyVersion,
      consentedAt: registrations.consentedAt,
      createdAt: registrations.createdAt,
      cancelledAt: registrations.cancelledAt,
      cursorAt: sql<string>`to_char(${registrations.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      timeZone: events.timezone,
      contentLocale: events.contentLocale,
    })
    .from(registrations)
    .innerJoin(events, eq(events.id, registrations.eventId))
    .where(
      and(
        eq(registrations.userId, userId),
        after
          ? sql`(${registrations.createdAt}, ${registrations.id}) > (${after.at}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(asc(registrations.createdAt), asc(registrations.id))
    .limit(PRIVACY.exportBatchSize);
  if (rows.length === 0) return { rows: [] as ExportedRegistration[], next: null };

  const ids = rows.map((row) => row.id);
  const titles = await titlesOf(db, [...new Set(rows.map((row) => row.eventId))], locale);
  const questionIds = [...new Set(rows.flatMap((row) => Object.keys(row.answers)))];
  const questions = questionIds.length
    ? await db
        .select({
          id: eventQuestions.id,
          label: eventQuestions.label,
          options: eventQuestions.options,
        })
        .from(eventQuestions)
        .where(inArray(eventQuestions.id, questionIds))
        .limit(questionIds.length)
    : [];
  const byQuestion = new Map(questions.map((question) => [question.id, question]));
  const cityIds = [
    ...new Set(rows.flatMap((row) => (row.sharedProfile.city ? [row.sharedProfile.city] : []))),
  ];
  const cityRows = cityIds.length
    ? await db
        .select({ id: cities.id, fr: cities.nameFr, ar: cities.nameAr, en: cities.nameEn })
        .from(cities)
        .where(inArray(sql`${cities.id}::text`, cityIds))
        .limit(cityIds.length)
    : [];
  const cityName = new Map(cityRows.map((row) => [row.id, pick(row, locale)]));
  const attendance = await db
    .select({
      registrationId: checkIns.registrationId,
      day: eventDays.dayDate,
      checkedInAt: checkIns.checkedInAt,
      method: checkIns.method,
    })
    .from(checkIns)
    .innerJoin(eventDays, eq(eventDays.id, checkIns.eventDayId))
    .where(and(inArray(checkIns.registrationId, ids), isNull(checkIns.removedAt)))
    .orderBy(asc(eventDays.dayDate))
    .limit(ids.length * 31);

  const answersOf = (answers: RegistrationAnswers, contentLocale: Locale) =>
    Object.entries(answers).map(([questionId, value]) => {
      const question = byQuestion.get(questionId);
      const label = question?.label ? questionText(question.label, locale, contentLocale) : "";
      const choice = (id: string) => {
        const option = question?.options.find((entry) => entry.id === id);
        return option ? questionText(option.label, locale, contentLocale) : id;
      };
      return {
        question: label || questionId,
        answer: Array.isArray(value) ? value.map(choice).join(", ") : choice(value),
      };
    });

  const exported = rows.map((row): ExportedRegistration => ({
    event: {
      title: titles.get(row.eventId) ?? "",
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      timeZone: row.timeZone,
    },
    status: row.status,
    source: row.source,
    registeredAt: row.createdAt.toISOString(),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    consent: {
      policyVersion: row.consentPolicyVersion,
      consentedAt: row.consentedAt?.toISOString() ?? null,
    },
    // The city as its name (the snapshot stores the id).
    sharedWithOrganizer: row.sharedProfile.city
      ? {
          ...row.sharedProfile,
          city: cityName.get(row.sharedProfile.city) ?? row.sharedProfile.city,
        }
      : row.sharedProfile,
    answers: answersOf(row.answers, row.contentLocale),
    attendance: attendance
      .filter((entry) => entry.registrationId === row.id)
      .map((entry) => ({
        day: entry.day,
        checkedInAt: entry.checkedInAt.toISOString(),
        method: entry.method,
      })),
  }));
  const last = rows.at(-1);
  return {
    rows: exported,
    next:
      rows.length === PRIVACY.exportBatchSize && last ? { at: last.cursorAt, id: last.id } : null,
  };
}

/** Every registration of the account, a page at a time (bounded). */
export async function* registrationPages(db: Database, userId: string, locale: Locale) {
  let after: { at: string; id: string } | null = null;
  let read = 0;
  do {
    const page = await readRegistrations(db, userId, locale, after);
    if (page.rows.length > 0) yield page.rows;
    read += page.rows.length;
    after = page.next;
  } while (after && read < PRIVACY.exportMaxRegistrations);
}

/** The JSON document, in chunks: the account first, then the registrations as they are read. */
async function* jsonChunks(db: Database, userId: string, account: Account, now: Date) {
  const { locale, ...head } = account;
  const header = JSON.stringify({ exportedAt: now.toISOString(), ...head }, null, 2);
  // Open the object again to append the registrations array.
  yield `${header.slice(0, -2)},\n  "registrations": [`;
  let first = true;
  for await (const page of registrationPages(db, userId, locale)) {
    for (const registration of page) {
      yield `${first ? "\n" : ",\n"}${JSON.stringify(registration)}`;
      first = false;
    }
  }
  yield "\n  ]\n}\n";
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/** A readable summary of the same data, as a standalone HTML page. */
async function* htmlChunks(db: Database, userId: string, account: Account, now: Date) {
  const { locale } = account;
  const t = await getTranslations({ locale, namespace: "privacy.export" });
  const labels = await getDataRequestLabels(locale);
  const format = getAppFormatter({ locale });
  const when = (iso: string | null) =>
    iso ? format.dateTime(new Date(iso), "adminDateTime") : "—";
  const text = (value: string | null | undefined) => escapeHtml(value?.trim() ? value : "—");
  const row = (label: string, value: string) =>
    `<tr><th scope="row">${escapeHtml(label)}</th><td dir="auto">${value}</td></tr>`;
  const dir = locale === "ar" ? "rtl" : "ltr";
  const { profile, preferences } = account;

  yield `<!doctype html><html lang="${locale}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(t("title"))}</title><style>body{font-family:system-ui,sans-serif;margin:24px auto;max-width:860px;padding:0 16px;line-height:1.5}table{border-collapse:collapse;width:100%;margin-block:8px 24px}th,td{border:1px solid;padding:6px 8px;text-align:start;vertical-align:top}th{width:35%}h2{margin-block-start:32px}</style></head><body>`;
  yield `<h1>${escapeHtml(t("title"))}</h1><p>${escapeHtml(t("generatedAt", { date: when(now.toISOString()) }))}</p>`;
  yield `<h2>${escapeHtml(t("profile"))}</h2><table>${[
    row(t("fields.firstName"), text(profile.firstName)),
    row(t("fields.lastName"), text(profile.lastName)),
    row(t("fields.email"), text(profile.email)),
    row(t("fields.phone"), text(profile.phone)),
    row(t("fields.birthDate"), text(profile.birthDate)),
    row(t("fields.city"), text(profile.city)),
    row(t("fields.language"), text(profile.language)),
    row(t("fields.createdAt"), escapeHtml(when(profile.createdAt))),
  ].join("")}</table>`;
  yield `<h2>${escapeHtml(t("interests"))}</h2><p dir="auto">${text(account.interests.join(", "))}</p>`;
  yield `<h2>${escapeHtml(t("preferences"))}</h2><table>${[
    row(t("fields.reminders"), escapeHtml(preferences.remindersByEmail ? t("yes") : t("no"))),
    row(t("fields.pushDevices"), text(preferences.pushDevices.map((d) => d.label).join(", "))),
  ].join("")}</table>`;
  yield `<h2>${escapeHtml(t("requests"))}</h2>`;
  yield account.requests.length === 0
    ? `<p>${escapeHtml(t("none"))}</p>`
    : `<table>${account.requests
        .map((request) =>
          row(
            `${labels.kinds[request.kind]} · ${when(request.createdAt)}`,
            `${escapeHtml(labels.statuses[request.status])}${request.resolutionNote ? ` — ${text(request.resolutionNote)}` : ""}`,
          ),
        )
        .join("")}</table>`;
  yield `<h2>${escapeHtml(t("registrations"))}</h2>`;
  let any = false;
  for await (const page of registrationPages(db, userId, locale)) {
    for (const registration of page) {
      any = true;
      const profile = registration.sharedWithOrganizer;
      const shared = (
        [
          [t("fields.firstName"), profile.first_name],
          [t("fields.lastName"), profile.last_name],
          [t("fields.email"), profile.email],
          [t("fields.phone"), profile.phone],
          [t("fields.city"), profile.city],
          [t("fields.birthDate"), profile.birth_date],
        ] as const
      )
        .filter(([, value]) => value !== undefined)
        .map(([label, value]) => `${escapeHtml(label)}: ${text(value)}`)
        .join("<br>");
      yield `<h3 dir="auto">${text(registration.event.title)}</h3><table>${[
        row(t("fields.eventDate"), escapeHtml(when(registration.event.startsAt))),
        row(t("fields.registeredAt"), escapeHtml(when(registration.registeredAt))),
        row(
          t("fields.status"),
          escapeHtml(
            registration.status === "confirmed"
              ? t("registrationStatus.confirmed")
              : t("registrationStatus.cancelled"),
          ),
        ),
        row(
          t("fields.consent"),
          `${text(registration.consent.policyVersion)} · ${escapeHtml(when(registration.consent.consentedAt))}`,
        ),
        row(t("fields.shared"), shared),
        ...registration.answers.map((answer) => row(answer.question, text(answer.answer))),
        row(
          t("fields.attendance"),
          text(registration.attendance.map((entry) => entry.day).join(", ")),
        ),
      ].join("")}</table>`;
    }
  }
  if (!any) yield `<p>${escapeHtml(t("none"))}</p>`;
  yield `<p><small>${escapeHtml(t("machineReadable"))}</small></p></body></html>`;
}

function toStream(chunks: AsyncGenerator<string>) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else controller.enqueue(encoder.encode(next.value));
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
}

/** The caller's data as a stream, generated on demand and never stored. */
export async function streamDataExport(
  db: Database,
  userId: string,
  exportFormat: ExportFormat,
  now = new Date(),
) {
  const account = await readAccount(db, userId);
  if (!account) return null;
  const chunks =
    exportFormat === "json"
      ? jsonChunks(db, userId, account, now)
      : htmlChunks(db, userId, account, now);
  return toStream(chunks);
}

/**
 * The download route's check: a signed-in account holding a proof of a fresh code
 * for that same account (set by `confirmDataDownloadAction`, ten minutes).
 */
export async function openDataExport(
  exportFormat: ExportFormat,
  now = new Date(),
): Promise<Result<ReadableStream<Uint8Array>>> {
  const actor = await requireUser();
  if (!actor.ok) return fail(actor.code);
  const secret = serverEnv.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set");
  const proof = (await cookies()).get(DOWNLOAD_PROOF_COOKIE)?.value;
  if (!verifyDownloadProof(proof, actor.value.userId, now, secret))
    return fail("FRESH_CODE_REQUIRED");
  const { db } = await import("@/db");
  const stream = await streamDataExport(db, actor.value.userId, exportFormat, now);
  return stream ? ok(stream) : fail("UNAUTHENTICATED");
}
