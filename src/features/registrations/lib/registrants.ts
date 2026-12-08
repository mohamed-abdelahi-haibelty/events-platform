import { TZDate } from "@date-fns/tz";
import { format as formatDate } from "date-fns";
import { z } from "zod";

import type { RegistrationAnswers, SharedProfile } from "@/db/schema/registrations";
import type { CheckInMethod } from "@/features/checkin/lib/decide";
import { REGISTRANTS, type Locale } from "@/lib/config";

import {
  hasOptions,
  isCustomQuestion,
  questionText,
  type CustomQuestion,
  type EventQuestion,
  type ProfileField,
} from "./questions";

/** Optional filter values: anything malformed is ignored, never an error. */
const optional = <T extends z.ZodType>(schema: T) => schema.optional().catch(undefined);
const day = z.iso.date();

/**
 * The registrant list's filters, read from the page's or the export's query string.
 * The same values drive the list and the export, so an export is what the list shows.
 */
export const registrantFiltersSchema = z
  .object({
    status: optional(z.enum(["confirmed", "cancelled"])),
    source: optional(z.enum(["online", "walk_in"])),
    from: optional(day),
    to: optional(day),
    question: optional(z.uuid()),
    option: optional(z.uuid()),
    q: optional(z.string().trim().min(1).max(REGISTRANTS.searchMaxLength)),
  })
  .transform(({ status, source, from, to, question, option, q }): RegistrantFilters => {
    // A date range reads in either order; a choice filter needs both of its halves.
    const [start, end] = from && to && from > to ? [to, from] : [from, to];
    return {
      ...(status ? { status } : {}),
      ...(source ? { source } : {}),
      ...(start ? { from: start } : {}),
      ...(end ? { to: end } : {}),
      ...(question && option ? { question, option } : {}),
      ...(q ? { q } : {}),
    };
  });
export type RegistrantFilters = {
  status?: "confirmed" | "cancelled";
  source?: "online" | "walk_in";
  /** Calendar days (`YYYY-MM-DD`) in the event's time zone, inclusive. */
  from?: string;
  to?: string;
  /** A choice question and one of its options. */
  question?: string;
  option?: string;
  /** Name or phone search. */
  q?: string;
};

/** Query-string values (first of a repeated key) parsed into filters. */
export function parseRegistrantFilters(
  raw: Record<string, string | string[] | undefined>,
): RegistrantFilters {
  const first = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]),
  );
  return registrantFiltersSchema.parse(first);
}

/** The filters as query-string entries (stable order, no empty values). */
export function filtersToQuery(filters: RegistrantFilters): Record<string, string> {
  const entries = Object.entries({
    status: filters.status,
    source: filters.source,
    from: filters.from,
    to: filters.to,
    question: filters.question,
    option: filters.option,
    q: filters.q,
  }).filter((entry): entry is [string, string] => typeof entry[1] === "string");
  return Object.fromEntries(entries);
}

/**
 * What the audit log keeps of an export's filters: codes, dates and ids only. A search
 * is personal data (a name or a phone number), so only its presence is recorded.
 */
export function auditFilters(filters: RegistrantFilters) {
  return {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.source ? { source: filters.source } : {}),
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.to ? { to: filters.to } : {}),
    ...(filters.question && filters.option
      ? { question: filters.question, option: filters.option }
      : {}),
    ...(filters.q ? { search: true as const } : {}),
  };
}

/** A list or export column. Fixed columns first, then shared profile fields, then questions. */
export type RegistrantColumn =
  | { key: "name" | "registered_at" | "status" | "source" | "check_in"; kind: "fixed" }
  | { key: `profile:${ProfileField}`; kind: "profile"; field: ProfileField }
  | { key: `question:${string}`; kind: "question"; question: CustomQuestion };

const FIXED_COLUMNS = ["name", "registered_at", "status", "source", "check_in"] as const;

/**
 * The columns of an event's registrant list: one per profile field the event asks to
 * share and one per question, in the event's order. An archived question keeps its
 * column while some registrant answered it.
 */
export function buildRegistrantColumns(
  questions: readonly EventQuestion[],
  answeredQuestionIds: ReadonlySet<string>,
): RegistrantColumn[] {
  const fixed = FIXED_COLUMNS.map((key) => ({ key, kind: "fixed" as const }));
  const profile = questions.flatMap((question): RegistrantColumn[] =>
    question.kind === "profile"
      ? [{ key: `profile:${question.profileField}`, kind: "profile", field: question.profileField }]
      : [],
  );
  const custom = questions
    .filter(isCustomQuestion)
    .filter((question) => !question.archived || answeredQuestionIds.has(question.id))
    .map((question): RegistrantColumn => ({
      key: `question:${question.id}`,
      kind: "question",
      question,
    }));
  return [...fixed, ...profile, ...custom];
}

/** The choice questions a list can be filtered by (archived ones included while answered). */
export function choiceFilterOptions(
  columns: readonly RegistrantColumn[],
  locale: Locale,
  contentLocale: Locale,
) {
  return columns.flatMap((column) =>
    column.kind === "question" && hasOptions(column.question.kind)
      ? [
          {
            id: column.question.id,
            label: questionText(column.question.label, locale, contentLocale),
            options: column.question.options.map((option) => ({
              id: option.id,
              label: questionText(option.label, locale, contentLocale),
            })),
          },
        ]
      : [],
  );
}

/** One registrant as the projection query returns it: snapshot, answers, status, dates. */
export type RegistrantRow = {
  id: string;
  status: "confirmed" | "cancelled";
  source: "online" | "walk_in";
  sharedProfile: SharedProfile;
  answers: RegistrationAnswers;
  /** Localised city names when the snapshot holds a city id. */
  cityName: string | null;
  createdAt: Date;
  cancelledAt: Date | null;
  consentedAt: Date | null;
  consentPolicyVersion: string | null;
  /** Live check-ins, one per event day present, in day order. */
  checkIns: { dayDate: string; at: Date; method: CheckInMethod }[];
  duplicateScans?: number;
};

/** Words a cell needs, from the catalogue of the reader's language. */
export type CellLabels = {
  status: Record<RegistrantRow["status"], string>;
  source: Record<RegistrantRow["source"], string>;
  /** Not checked in on any day. */
  checkInPending: string;
  /** A registrant whose account was erased: the snapshot has no name any more. */
  anonymised: string;
  checkInMethod: Record<CheckInMethod, string>;
  /** A one-day event: present at `time`, recorded by `method`. */
  checkInPresent: (time: string, method: string) => string;
  /** A multi-day event: present `count` days of `total`, on `dates` (YYYY-MM-DD). */
  checkInDays: (count: number, total: number, dates: string) => string;
};

export type CellContext = {
  locale: Locale;
  contentLocale: Locale;
  timeZone: string;
  /** The event's number of days: attendance reads per day when it has several. */
  dayCount: number;
  labels: CellLabels;
};

/** A registration date as `YYYY-MM-DD HH:mm` in the event's time zone (sortable, any locale). */
export function formatRegisteredAt(at: Date, timeZone: string): string {
  return formatDate(new TZDate(at, timeZone), "yyyy-MM-dd HH:mm");
}

export function registrantName(profile: SharedProfile): string {
  return [profile.first_name, profile.last_name].filter(Boolean).join(" ");
}

function profileValue(row: RegistrantRow, field: ProfileField): string {
  switch (field) {
    case "city":
      return row.sharedProfile.city ? (row.cityName ?? "") : "";
    case "email":
    case "phone":
    case "birth_date":
      return row.sharedProfile[field] ?? "";
    default: {
      const unknown: never = field;
      throw new Error(`Unknown profile field ${String(unknown)}`);
    }
  }
}

function answerValue(
  question: CustomQuestion,
  answer: string | string[] | undefined,
  context: CellContext,
) {
  if (answer === undefined) return "";
  const values = Array.isArray(answer) ? answer : [answer];
  if (!hasOptions(question.kind)) return values.join(", ");
  return values
    .map((id) => {
      const option = question.options.find((entry) => entry.id === id);
      return option ? questionText(option.label, context.locale, context.contentLocale) : "";
    })
    .filter(Boolean)
    .join(", ");
}

/** Attendance: per day for a multi-day event, the time and method for a one-day event. */
function attendanceText(row: RegistrantRow, context: CellContext): string {
  const { labels } = context;
  const [first] = row.checkIns;
  if (!first) return labels.checkInPending;
  if (context.dayCount <= 1)
    return labels.checkInPresent(
      formatDate(new TZDate(first.at, context.timeZone), "HH:mm"),
      labels.checkInMethod[first.method],
    );
  return labels.checkInDays(
    row.checkIns.length,
    context.dayCount,
    row.checkIns.map((checkIn) => checkIn.dayDate).join(", "),
  );
}

function fixedValue(
  row: RegistrantRow,
  key: Extract<RegistrantColumn, { kind: "fixed" }>["key"],
  context: CellContext,
): string {
  switch (key) {
    case "name":
      return registrantName(row.sharedProfile) || context.labels.anonymised;
    case "registered_at":
      return formatRegisteredAt(row.createdAt, context.timeZone);
    case "status":
      return context.labels.status[row.status];
    case "source":
      return context.labels.source[row.source];
    case "check_in":
      return attendanceText(row, context);
  }
}

/** The text of one cell, the same in the list and in the exported files. */
export function cellText(
  row: RegistrantRow,
  column: RegistrantColumn,
  context: CellContext,
): string {
  switch (column.kind) {
    case "fixed":
      return fixedValue(row, column.key, context);
    case "profile":
      return profileValue(row, column.field);
    case "question":
      return answerValue(column.question, row.answers[column.question.id], context);
    default: {
      const unknown: never = column;
      throw new Error(`Unknown column ${String(unknown)}`);
    }
  }
}

/** Headers of the fixed and profile columns, in the reader's language. */
export type ColumnLabels = Record<Exclude<RegistrantColumn, { kind: "question" }>["key"], string>;

/** The header of a column, given the fixed and profile labels of the reader's language. */
export function columnLabel(
  column: RegistrantColumn,
  labels: ColumnLabels,
  context: Pick<CellContext, "locale" | "contentLocale">,
): string {
  return column.kind === "question"
    ? questionText(column.question.label, context.locale, context.contentLocale)
    : labels[column.key];
}

/** Analytics never sees an exact count: a bucket is enough to size usage. */
export function rowCountBucket(count: number): "0" | "1-50" | "51-500" | "501-5000" | "5001+" {
  if (count <= 0) return "0";
  if (count <= 50) return "1-50";
  if (count <= 500) return "51-500";
  if (count <= 5000) return "501-5000";
  return "5001+";
}

/**
 * Whether the list polls: while the event is within its active window, from the
 * opening of registration (else its publication) to its end. Outside it the list
 * refreshes on focus and on demand only.
 */
export function isListLive(
  event: {
    status: string;
    registrationOpensAt: Date | null;
    publishedAt: Date | null;
    endsAt: Date;
  },
  now: Date,
): boolean {
  const opensAt = event.registrationOpensAt ?? event.publishedAt;
  return (
    event.status === "published" &&
    opensAt !== null &&
    opensAt.getTime() <= now.getTime() &&
    now.getTime() <= event.endsAt.getTime()
  );
}

/** The columns a list shows before the organizer picks others (in the event's order). */
const FIRST_COLUMNS: ReadonlySet<string> = new Set([
  "name",
  "registered_at",
  "status",
  "check_in",
  "profile:phone",
]);

/**
 * The list's columns shown at first: who, when, the status, attendance and the phone.
 * The others (source, email, city, answers…) stay one click away in the column chooser
 * and are always in the exports.
 */
export function initiallyShownColumns(keys: readonly string[]): string[] {
  return keys.filter((key) => FIRST_COLUMNS.has(key));
}

/**
 * The rows a page shows among all matching registrants ("51–100 of 132"). The page
 * number only labels the keyset page: a stale one never counts past the total.
 */
export function pageRange({
  page,
  pageSize,
  shown,
  total,
}: {
  page: number;
  pageSize: number;
  shown: number;
  total: number;
}): { start: number; end: number } {
  if (shown === 0) return { start: 0, end: 0 };
  const start = (page - 1) * pageSize + 1;
  const end = start + shown - 1;
  if (end <= total) return { start, end };
  return { start: Math.max(1, total - shown + 1), end: total };
}
