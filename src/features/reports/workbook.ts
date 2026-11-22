import "server-only";

import { getTranslations } from "next-intl/server";

import type { SheetCell, WorkbookSheet } from "@/features/registrations/lib/spreadsheet";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

import { getAgeBandLabels } from "./labels";
import type { ReportView } from "./queries";

type Row = WorkbookSheet["rows"][number];
const row = (...cells: SheetCell[]): Row => ({ cells });
const head = (...cells: string[]): Row => ({ cells, header: true });
const blank: Row = { cells: [] };
const rate = (value: number | null): SheetCell => (value === null ? "" : { percent: value });

/**
 * The report as workbook sheets, in `locale`: Summary, Breakdown and, with the paid
 * option only, Attendance by day and Attendance by hour. Aggregates only: the list of
 * people is the registrant export.
 */
export async function reportSheets(view: ReportView, locale: Locale): Promise<WorkbookSheet[]> {
  const t = await getTranslations({ locale, namespace: "report" });
  const ageBands = await getAgeBandLabels(locale);
  const { event, report } = view;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const { totals, attendance } = report;

  const summary: Row[] = [
    head(t("export.event"), event.title),
    row(t("export.organizer"), event.organizerName),
    row(
      t("export.dates"),
      format.dateTimeRange(event.startsAt, event.endsAt, { dateStyle: "long", timeStyle: "short" }),
    ),
    row(
      t("export.generatedAt"),
      format.dateTime(view.now, { dateStyle: "long", timeStyle: "short" }),
    ),
    blank,
    head(t("export.metric"), t("export.value")),
    row(t("registrations.confirmed"), totals.confirmed),
    row(t("registrations.cancelled"), totals.cancelled),
    row(t("registrations.online"), totals.online),
    row(t("registrations.walkIn"), totals.walkIn),
    ...(attendance
      ? [
          row(t("attendance.present"), attendance.summary.unique),
          row(t("attendance.rate"), rate(attendance.summary.rate)),
          row(t("attendance.methodQr"), attendance.methods.qr),
          row(t("attendance.methodManual"), attendance.methods.manual),
          row(t("attendance.methodWalkIn"), attendance.methods.walk_in),
          row(t("attendance.duplicates"), attendance.duplicates),
        ]
      : []),
    blank,
    head(t("registrations.byDay")),
    head(t("registrations.date"), t("registrations.count")),
    ...report.byDay.map((day) => row(day.date, day.count)),
  ];

  const breakdown: Row[] = [];
  for (const question of report.questions) {
    breakdown.push(
      head(question.archived ? `${question.label} (${t("breakdown.archived")})` : question.label),
      head(t("breakdown.option"), t("breakdown.count"), t("breakdown.share")),
      ...question.options.map((option) => row(option.label, option.count, rate(option.share))),
      row(t("breakdown.respondentsLabel"), question.respondents),
      blank,
    );
  }
  if (report.cities) {
    breakdown.push(
      head(t("breakdown.city")),
      head(t("breakdown.option"), t("breakdown.count")),
      ...report.cities.items.map((city) => row(city.name, city.count)),
      ...(report.cities.other ? [row(t("breakdown.otherCities"), report.cities.other)] : []),
      row(t("breakdown.notShared"), report.cities.notShared),
      blank,
    );
  }
  if (report.ages) {
    breakdown.push(
      head(t("breakdown.age")),
      head(t("breakdown.option"), t("breakdown.count")),
      ...report.ages.bands.map((band) => row(ageBands[band.band], band.count)),
      row(t("breakdown.notShared"), report.ages.notShared),
    );
  }
  if (!breakdown.length) breakdown.push(row(t("breakdown.empty")));

  const sheets: WorkbookSheet[] = [
    { name: t("export.summary"), rows: summary },
    { name: t("export.breakdown"), rows: breakdown },
  ];
  if (attendance) {
    sheets.push(
      {
        name: t("export.attendanceByDay"),
        rows: [
          head(
            t("attendance.day"),
            t("registrations.date"),
            t("attendance.present"),
            t("attendance.rate"),
          ),
          ...attendance.summary.days.map((day, index) =>
            row(index + 1, day.date, day.present, rate(day.rate)),
          ),
          row(t("attendance.total"), "", attendance.summary.unique, rate(attendance.summary.rate)),
        ],
      },
      {
        name: t("export.attendanceByHour"),
        rows: [
          head(t("registrations.date"), t("attendance.hour"), t("attendance.arrivals")),
          ...attendance.hourly.flatMap((day) =>
            day.hours.map((hour) => row(day.date, hour.label, hour.count)),
          ),
        ],
      },
    );
  }
  return sheets;
}
