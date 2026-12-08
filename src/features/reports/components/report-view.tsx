import { ArrowLeftIcon, FileSpreadsheetIcon, LockIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Stat } from "@/components/stat";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

import { getRateFormatter } from "../format-rate";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { getAgeBandLabels } from "../labels";
import type { ChoiceBreakdown } from "../lib/breakdown";
import type { ReportView as ReportData } from "../queries";
import { ColumnChart, LineChart } from "@/components/charts";
import { PrintButton } from "./print-button";
import { ReportTracker } from "./report-tracker";
import "./report-print.css";

type Props = { view: ReportData; locale: Locale };
type Formatter = ReturnType<typeof getAppFormatter>;

/** A calendar day key (`yyyy-MM-dd`) as a short date; the key is already local. */
const dayDate = (date: string) => new Date(`${date}T00:00:00Z`);

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="rp-section flex flex-col gap-3">
      <h2 id={id} className="font-display text-h2">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** One answer table: options with a bar, their count and their share. */
function BreakdownTable({
  title,
  meta,
  rows,
  columns,
  format,
}: {
  title: string;
  meta: string;
  rows: { key: string; label: string; count: number; share: number | null }[];
  columns: [string, string, string];
  format: Formatter;
}) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <Card className="rp-block gap-3 p-4">
      <div className="flex flex-col gap-0.5">
        <h3 className="font-display text-h3 wrap-break-word">
          <bdi>{title}</bdi>
        </h3>
        <p className="text-small text-muted-foreground">{meta}</p>
      </div>
      <table className="w-full text-small">
        <thead className="sr-only">
          <tr>
            <th scope="col">{columns[0]}</th>
            <th scope="col">{columns[1]}</th>
            <th scope="col">{columns[2]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="align-middle">
              <th scope="row" className="w-2/5 py-1.5 pe-2 text-start font-normal wrap-break-word">
                <bdi>{row.label}</bdi>
              </th>
              <td className="py-1.5">
                <div className="h-2.5 rounded-full bg-muted" aria-hidden>
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${(row.count / max) * 100}%` }}
                  />
                </div>
              </td>
              <td className="w-20 py-1.5 ps-2 text-end tabular-nums">
                {format.number(row.count)}
                {row.share === null ? null : (
                  <span className="text-muted-foreground">
                    {" · "}
                    {format.number(row.share, "percent")}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** The participation report: registrations and answers; attendance with the paid option. */
export async function ReportView({ view, locale }: Props) {
  const t = await getTranslations("report");
  const tCommon = await getTranslations("common");
  const ageBands = await getAgeBandLabels(locale);
  const { event, report, paid, now } = view;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const days = getAppFormatter({ locale, timeZone: "UTC" });
  const shortDay = (date: string) => days.dateTime(dayDate(date), "eventCardDate");
  const exportHref = `/api/organizer/events/${event.id}/report/export?locale=${locale}`;
  const columns: [string, string, string] = [
    t("breakdown.option"),
    t("breakdown.count"),
    t("breakdown.share"),
  ];
  const questionMeta = (question: ChoiceBreakdown) =>
    [
      t("breakdown.respondents", { count: question.respondents }),
      question.kind === "multiple_choice" ? t("breakdown.multiple") : null,
      question.archived ? t("breakdown.archived") : null,
    ]
      .filter(Boolean)
      .join(" · ");
  const first = report.byDay[0];
  const last = report.byDay.at(-1);
  const formatRate = await getRateFormatter(format);
  const percent = (value: number | null) => formatRate(value, t("attendance.noRate"));

  return (
    <div className="flex flex-col gap-6">
      <ReportTracker />
      <header className="rp-print-only rp-block border-b pb-3">
        <p className="text-small font-semibold">{tCommon("appName")}</p>
        <p className="font-display text-h1">{t("title")}</p>
        <p className="font-display text-h2">
          <bdi>{event.title}</bdi>
        </p>
        <p className="text-small">
          {t("organizer", { name: event.organizerName })} ·{" "}
          {format.dateTimeRange(event.startsAt, event.endsAt, "eventCardDate")}
        </p>
        <p className="text-small text-muted-foreground">
          {t("generatedAt", { date: format.dateTime(now, "emailDateTime") })}
        </p>
      </header>

      <div className="flex flex-col gap-4" data-rp-screen-only>
        <Link
          href={{ pathname: "/organizer/events/[id]/overview", params: { id: event.id } }}
          className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
          aria-label={t("back")}
        >
          <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
        </Link>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="font-display text-h1">{t("title")}</h1>
            <p className="text-small wrap-break-word text-muted-foreground">
              <bdi>{event.title}</bdi> · {format.dateTime(event.startsAt, "eventCardDate")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={exportHref} download className={buttonVariants({ size: "md" })}>
              <FileSpreadsheetIcon aria-hidden />
              {t("exportExcel")}
            </a>
            <PrintButton
              eventId={event.id}
              locale={locale}
              label={t("savePdf")}
              failed={t("printFailed")}
            />
          </div>
        </div>
      </div>

      <Section id="report-registrations" title={t("registrations.title")}>
        <div className="rp-block grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Stat
            label={t("registrations.confirmed")}
            value={format.number(report.totals.confirmed)}
          />
          <Stat
            tone="lime"
            label={t("registrations.cancelled")}
            value={format.number(report.totals.cancelled)}
          />
          <Card className="gap-1 px-4 py-3.5">
            <p className="text-xs font-semibold">{t("registrations.online")}</p>
            <p className="font-display text-stat tabular-nums">
              {format.number(report.totals.online)}
            </p>
          </Card>
          <Card className="gap-1 px-4 py-3.5">
            <p className="text-xs font-semibold">{t("registrations.walkIn")}</p>
            <p className="font-display text-stat tabular-nums">
              {format.number(report.totals.walkIn)}
            </p>
          </Card>
        </div>
        <Card className="rp-block gap-3 p-4">
          <h3 className="font-display text-h3">{t("registrations.byDay")}</h3>
          {first && last ? (
            <LineChart
              points={report.byDay.map((day) => ({
                key: day.date,
                label: shortDay(day.date),
                value: day.count,
              }))}
              description={t("registrations.chart", {
                from: shortDay(first.date),
                to: shortDay(last.date),
              })}
              dataLabel={t("showData")}
              columns={[t("registrations.date"), t("registrations.count")]}
              formatValue={(value) => format.number(value)}
            />
          ) : (
            <p className="text-small text-muted-foreground">{t("registrations.empty")}</p>
          )}
        </Card>
      </Section>

      <Section id="report-breakdown" title={t("breakdown.title")}>
        {report.questions.length === 0 && !report.cities && !report.ages ? (
          <p className="text-small text-muted-foreground">{t("breakdown.empty")}</p>
        ) : null}
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          {report.questions.map((question) => (
            <BreakdownTable
              key={question.questionId}
              title={question.label}
              meta={questionMeta(question)}
              rows={question.options.map((option) => ({ key: option.id, ...option }))}
              columns={columns}
              format={format}
            />
          ))}
          {report.cities ? (
            <BreakdownTable
              title={t("breakdown.city")}
              meta={t("breakdown.respondents", {
                count: report.totals.confirmed - report.cities.notShared,
              })}
              rows={[
                ...report.cities.items.map((city) => ({
                  key: city.name,
                  label: city.name,
                  count: city.count,
                  share: null,
                })),
                ...(report.cities.other
                  ? [
                      {
                        key: "other",
                        label: t("breakdown.otherCities"),
                        count: report.cities.other,
                        share: null,
                      },
                    ]
                  : []),
                {
                  key: "not-shared",
                  label: t("breakdown.notShared"),
                  count: report.cities.notShared,
                  share: null,
                },
              ]}
              columns={columns}
              format={format}
            />
          ) : null}
          {report.ages ? (
            <BreakdownTable
              title={t("breakdown.age")}
              meta={t("breakdown.respondents", {
                count: report.totals.confirmed - report.ages.notShared,
              })}
              rows={[
                ...report.ages.bands.map((band) => ({
                  key: band.band,
                  label: ageBands[band.band],
                  count: band.count,
                  share: null,
                })),
                {
                  key: "not-shared",
                  label: t("breakdown.notShared"),
                  count: report.ages.notShared,
                  share: null,
                },
              ]}
              columns={columns}
              format={format}
            />
          ) : null}
        </div>
      </Section>

      <Section id="report-attendance" title={t("attendance.title")}>
        {report.attendance ? (
          <>
            <div className="rp-block grid grid-cols-2 gap-2.5 lg:grid-cols-3">
              <Stat
                label={t("attendance.present")}
                value={format.number(report.attendance.summary.unique)}
                delta={t("attendance.presentHint")}
              />
              <Stat
                tone="lime"
                label={t("attendance.rate")}
                value={percent(report.attendance.summary.rate)}
                delta={t("attendance.rateHint")}
              />
              <Card className="col-span-2 gap-1 px-4 py-3.5 lg:col-span-1">
                <p className="text-xs font-semibold">{t("attendance.duplicates")}</p>
                <p className="font-display text-stat tabular-nums">
                  {format.number(report.attendance.duplicates)}
                </p>
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("attendance.duplicatesHint")}
                </p>
              </Card>
            </div>
            {report.attendance.summary.days.length > 1 ? (
              <Card className="rp-block gap-3 p-4">
                <h3 className="font-display text-h3">{t("attendance.byDay")}</h3>
                <table className="w-full text-small">
                  <thead>
                    <tr className="border-b">
                      <th scope="col" className="py-1.5 text-start font-semibold">
                        {t("attendance.day")}
                      </th>
                      <th scope="col" className="py-1.5 text-end font-semibold">
                        {t("attendance.present")}
                      </th>
                      <th scope="col" className="py-1.5 text-end font-semibold">
                        {t("attendance.rate")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.attendance.summary.days.map((day, index) => (
                      <tr key={day.dayId} className="border-b">
                        <th scope="row" className="py-1.5 text-start font-normal">
                          {t("attendance.dayLabel", {
                            number: String(index + 1),
                            date: shortDay(day.date),
                          })}
                        </th>
                        <td className="py-1.5 text-end tabular-nums">
                          {format.number(day.present)}
                        </td>
                        <td className="py-1.5 text-end tabular-nums">{percent(day.rate)}</td>
                      </tr>
                    ))}
                    <tr>
                      <th scope="row" className="py-1.5 text-start font-semibold">
                        {t("attendance.total")}
                      </th>
                      <td className="py-1.5 text-end font-semibold tabular-nums">
                        {format.number(report.attendance.summary.unique)}
                      </td>
                      <td className="py-1.5 text-end font-semibold tabular-nums">
                        {percent(report.attendance.summary.rate)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </Card>
            ) : null}
            <div
              className={cn(
                "grid grid-cols-1 gap-2.5",
                report.attendance.hourly.length > 1 && "lg:grid-cols-2",
              )}
            >
              {report.attendance.hourly.map((day, index) => (
                <Card key={day.dayId} className="rp-block gap-3 p-4">
                  <h3 className="font-display text-h3">
                    {t("attendance.byHour")}
                    {report.attendance && report.attendance.hourly.length > 1
                      ? ` · ${t("attendance.dayLabel", { number: String(index + 1), date: shortDay(day.date) })}`
                      : null}
                  </h3>
                  {day.hours.length ? (
                    <ColumnChart
                      points={day.hours.map((hour) => ({
                        key: hour.hour,
                        label: hour.label,
                        value: hour.count,
                      }))}
                      description={t("attendance.chart", { date: shortDay(day.date) })}
                      dataLabel={t("showData")}
                      columns={[t("attendance.hour"), t("attendance.arrivals")]}
                      formatValue={(value) => format.number(value)}
                    />
                  ) : (
                    <p className="text-small text-muted-foreground">{t("attendance.noArrivals")}</p>
                  )}
                </Card>
              ))}
            </div>
            <Card className="rp-block gap-3 p-4">
              <h3 className="font-display text-h3">{t("attendance.methods")}</h3>
              <dl className="grid grid-cols-1 gap-2 text-small sm:grid-cols-3">
                {(
                  [
                    ["qr", t("attendance.methodQr")],
                    ["manual", t("attendance.methodManual")],
                    ["walk_in", t("attendance.methodWalkIn")],
                  ] as const
                ).map(([method, label]) => (
                  <div
                    key={method}
                    className="flex justify-between gap-2 rounded-md bg-muted px-3 py-2"
                  >
                    <dt>{label}</dt>
                    <dd className="font-semibold tabular-nums">
                      {format.number(report.attendance?.methods[method] ?? 0)}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          </>
        ) : (
          <Card className="rp-block gap-3 p-4" data-testid="report-locked">
            <p className="inline-flex items-center gap-2 text-xs font-semibold">
              <LockIcon aria-hidden className="size-4" />
              {t("locked.badge")}
            </p>
            <h3 className="font-display text-h3">{t("locked.title")}</h3>
            <p className="text-small">{t("locked.body")}</p>
            <p className="text-small text-muted-foreground">{t("locked.manual")}</p>
            <Link
              href={{ pathname: "/organizer/events/[id]/options", params: { id: event.id } }}
              className={buttonVariants({ variant: "secondary", className: "self-start" })}
              data-rp-screen-only
            >
              {t("locked.action")}
            </Link>
          </Card>
        )}
      </Section>

      {paid ? null : (
        <p className="rp-print-only rp-print-footer">
          {t("footer", { appName: tCommon("appName") })}
        </p>
      )}
    </div>
  );
}
