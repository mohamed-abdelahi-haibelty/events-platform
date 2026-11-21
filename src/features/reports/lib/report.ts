import type { CheckInMethod } from "@/features/checkin/lib/decide";
import {
  isCustomQuestion,
  questionText,
  type EventQuestion,
} from "@/features/registrations/lib/questions";
import type { Locale } from "@/lib/config";

import {
  attendanceSummary,
  hourlyByDay,
  methodTotals,
  type AttendanceSummary,
  type DayHours,
  type HourCount,
  type ReportDay,
} from "./attendance";
import {
  ageBands,
  choiceBreakdowns,
  topCategories,
  type AgeBreakdown,
  type ChoiceBreakdown,
  type OptionCount,
  type RespondentCount,
} from "./breakdown";
import {
  fillDays,
  registrationTotals,
  type DayCount,
  type RegistrationTotals,
  type StatusSourceCount,
} from "./registrations";

/** What the aggregate queries return for one event: groups and counts, no person. */
export type ReportAggregates = {
  questions: EventQuestion[];
  statusSource: StatusSourceCount[];
  byDay: DayCount[];
  options: OptionCount[];
  respondents: RespondentCount[];
  /** Present when the event asks for the city. `name` is null when not shared. */
  cities:
    { cityId: string | null; name: Partial<Record<Locale, string>> | null; count: number }[] | null;
  /** Present when the event asks for the birth date. `age` is null when not shared. */
  ages: { age: number | null; count: number }[] | null;
  /** Present only for an event with the paid scanning option. */
  attendance: {
    perDay: { dayId: string; count: number }[];
    unique: number;
    hourly: HourCount[];
    methods: { method: CheckInMethod; count: number }[];
    duplicates: number;
  } | null;
};

export type CityBreakdown = {
  items: { name: string; count: number }[];
  other: number;
  notShared: number;
};

export type Report = {
  totals: RegistrationTotals;
  byDay: DayCount[];
  questions: ChoiceBreakdown[];
  cities: CityBreakdown | null;
  ages: AgeBreakdown | null;
  attendance: {
    summary: AttendanceSummary;
    hourly: DayHours[];
    methods: Record<CheckInMethod, number>;
    duplicates: number;
  } | null;
};

const nameIn = (names: Partial<Record<Locale, string>>, locale: Locale) =>
  names[locale] || names.fr || names.en || names.ar || "";

/** Shapes and labels the aggregates in the reader's language. */
export function shapeReport(
  raw: ReportAggregates,
  {
    days,
    locale,
    contentLocale,
    topCities,
  }: { days: readonly ReportDay[]; locale: Locale; contentLocale: Locale; topCities: number },
): Report {
  const totals = registrationTotals(raw.statusSource);
  const cities = raw.cities
    ? (() => {
        const shared = raw.cities.filter((row) => row.cityId !== null && row.name);
        const top = topCategories(
          shared.map((row) => ({ key: nameIn(row.name ?? {}, locale), count: row.count })),
          topCities,
        );
        return {
          items: top.items.map((item) => ({ name: item.key, count: item.count })),
          other: top.other,
          notShared: raw.cities
            .filter((row) => row.cityId === null || !row.name)
            .reduce((sum, row) => sum + row.count, 0),
        };
      })()
    : null;
  const ages = raw.ages
    ? ageBands(
        raw.ages.flatMap((row) => (row.age === null ? [] : [{ age: row.age, count: row.count }])),
        raw.ages.filter((row) => row.age === null).reduce((sum, row) => sum + row.count, 0),
      )
    : null;
  return {
    totals,
    byDay: fillDays(raw.byDay),
    questions: choiceBreakdowns(
      raw.questions.filter(isCustomQuestion),
      raw.options,
      raw.respondents,
      (text) => questionText(text, locale, contentLocale),
    ),
    cities,
    ages,
    attendance: raw.attendance
      ? {
          summary: attendanceSummary({
            days,
            perDay: raw.attendance.perDay,
            unique: raw.attendance.unique,
            confirmed: totals.confirmed,
          }),
          hourly: hourlyByDay(days, raw.attendance.hourly),
          methods: methodTotals(raw.attendance.methods),
          duplicates: raw.attendance.duplicates,
        }
      : null,
  };
}
