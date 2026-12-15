import { ArrowLeftIcon, FileSpreadsheetIcon, LockIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { ColumnChart, LineChart } from "@/components/charts";
import { Stat } from "@/components/stat";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { getRateFormatter } from "../format-rate";
import { getAgeBandLabels } from "../labels";
import type { ChoiceBreakdown } from "../lib/breakdown";
import { peakOf } from "../lib/peak";
import { reportPhase, type ReportPhase } from "../lib/phase";
import type { ReportView as ReportData } from "../queries";
import { PrintButton } from "./print-button";
import { ReportTracker } from "./report-tracker";
import "./report-print.css";

type Props = {
  view: ReportData;
  locale: Locale;
  /** The one-tap request of the QR option (`OptionOffer`), in the locked attendance. */
  offer?: React.ReactNode;
};
type Formatter = ReturnType<typeof getAppFormatter>;
type BreakdownRow = {
  key: string;
  label: string;
  count: number;
  share: number | null;
  /** "Not shared" and "other": drawn quieter, so the answers people gave lead. */
  muted?: boolean;
};

/** A calendar day key (`yyyy-MM-dd`) as a short date; the key is already local. */
const dayDate = (date: string) => new Date(`${date}T00:00:00Z`);

/** The status dot: sky before, lime while it runs, ink once over, red when cancelled. */
const PHASE_DOT: Record<ReportPhase, string> = {
  upcoming: "bg-brand-sky",
  live: "bg-brand-lime ring-2 ring-primary/15",
  ended: "bg-primary",
  cancelled: "bg-destructive",
};

function Section({
  id,
  title,
  hideTitle = false,
  children,
  ...rest
}: {
  id: string;
  title: string;
  hideTitle?: boolean;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLElement>) {
  return (
    <section aria-labelledby={id} className="rp-section flex flex-col gap-3" {...rest}>
      <h2 id={id} className={cn("font-display text-h2", hideTitle && "sr-only")}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A card's title with a short fact under it (respondents, the peak, the duplicates). */
function CardHeading({ title, meta }: { title: string; meta?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      <h3 className="font-display text-h3 wrap-break-word">
        <bdi>{title}</bdi>
      </h3>
      {meta ? <p className="text-small text-muted-foreground">{meta}</p> : null}
    </div>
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
  rows: BreakdownRow[];
  columns: [string, string, string];
  format: Formatter;
}) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <Card className="rp-block gap-3 p-4">
      <CardHeading title={title} meta={meta} />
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
              <th
                scope="row"
                className={cn(
                  "w-2/5 py-1.5 pe-2 text-start font-normal wrap-break-word",
                  row.muted && "text-muted-foreground",
                )}
              >
                <bdi>{row.label}</bdi>
              </th>
              <td className="py-1.5">
                <div className="h-2.5 rounded-full bg-muted" aria-hidden>
                  <div
                    className={cn(
                      "h-full rounded-full",
                      row.muted ? "bg-muted-foreground/40" : "bg-primary",
                    )}
                    style={{ width: `${(row.count / max) * 100}%` }}
                  />
                </div>
              </td>
              <td className="w-24 py-1.5 ps-2 text-end whitespace-nowrap tabular-nums">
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

/**
 * The participation report. It opens on the result (registered, present, rate) and
 * where the event stands, then the details: attendance first when the paid option
 * gives it, registrations over time, the answers.
 */
export async function ReportView({ view, locale, offer }: Props) {
  const t = await getTranslations("report");
  const tCommon = await getTranslations("common");
  const ageBands = await getAgeBandLabels(locale);
  const { event, report, paid, now } = view;
  const { totals, attendance } = report;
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
  /** City and age shares are of everyone registered, "not shared" included. */
  const ofRegistered = (count: number) => (totals.confirmed > 0 ? count / totals.confirmed : null);
  const formatRate = await getRateFormatter(format);
  const percent = (value: number | null) => formatRate(value, t("attendance.noRate"));

  const phase = reportPhase(event, now);
  // Literal keys, so the translation check sees them.
  const phaseLabel = {
    upcoming: t("phase.upcoming"),
    live: t("phase.live"),
    ended: t("phase.ended", { date: format.dateTime(event.endsAt, "eventCardDate") }),
    cancelled: t("phase.cancelled"),
  }[phase];
  const asOf = t("asOf", { date: format.dateTime(now, "emailDateTime") });

  const dayPoints = report.byDay.map((day) => ({
    key: day.date,
    label: shortDay(day.date),
    value: day.count,
  }));
  const busiestDay = peakOf(dayPoints);
  const first = report.byDay[0];
  const last = report.byDay.at(-1);
  const awaitingAttendance =
    phase === "upcoming" && attendance !== null && attendance.summary.unique === 0;
  const methodsTotal = attendance
    ? attendance.methods.qr + attendance.methods.manual + attendance.methods.walk_in
    : 0;

  const summary = (
    <Section id="report-summary" title={t("summary")} hideTitle>
      <div className="rp-block grid grid-cols-2 gap-2.5 lg:grid-cols-3">
        <Stat
          span={2}
          className="lg:col-span-1"
          label={t("registrations.confirmed")}
          value={format.number(totals.confirmed)}
          delta={t("registrations.split", {
            online: format.number(totals.online),
            walkIn: format.number(totals.walkIn),
          })}
        />
        {attendance ? (
          <>
            <Stat
              tone="default"
              label={t("attendance.present")}
              value={format.number(attendance.summary.unique)}
              delta={t("attendance.presentHint")}
            />
            <Stat
              tone="lime"
              label={t("attendance.rate")}
              value={percent(attendance.summary.rate)}
              delta={t("attendance.rateHint")}
            />
          </>
        ) : null}
      </div>
    </Section>
  );

  const registrationsSection = (
    <Section id="report-registrations" title={t("registrations.title")}>
      <Card className="rp-block gap-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <CardHeading
            title={t("registrations.byDay")}
            meta={
              busiestDay
                ? t("registrations.peak", {
                    date: busiestDay.label,
                    count: format.number(busiestDay.value),
                  })
                : null
            }
          />
          <p className="text-small text-muted-foreground tabular-nums">
            {t("registrations.cancelledCount", { count: totals.cancelled })}
          </p>
        </div>
        {first && last ? (
          <LineChart
            points={dayPoints}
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
  );

  const breakdownSection = (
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
              count: totals.confirmed - report.cities.notShared,
            })}
            rows={[
              ...report.cities.items.map((city) => ({
                key: city.name,
                label: city.name,
                count: city.count,
                share: ofRegistered(city.count),
              })),
              ...(report.cities.other
                ? [
                    {
                      key: "other",
                      label: t("breakdown.otherCities"),
                      count: report.cities.other,
                      share: ofRegistered(report.cities.other),
                      muted: true,
                    },
                  ]
                : []),
              {
                key: "not-shared",
                label: t("breakdown.notShared"),
                count: report.cities.notShared,
                share: ofRegistered(report.cities.notShared),
                muted: true,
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
              count: totals.confirmed - report.ages.notShared,
            })}
            rows={[
              ...report.ages.bands.map((band) => ({
                key: band.band,
                label: ageBands[band.band],
                count: band.count,
                share: ofRegistered(band.count),
              })),
              {
                key: "not-shared",
                label: t("breakdown.notShared"),
                count: report.ages.notShared,
                share: ofRegistered(report.ages.notShared),
                muted: true,
              },
            ]}
            columns={columns}
            format={format}
          />
        ) : null}
      </div>
    </Section>
  );

  const attendanceSection = attendance ? (
    <Section id="report-attendance" title={t("attendance.title")}>
      {awaitingAttendance ? (
        <p className="text-small text-muted-foreground">{t("attendance.upcoming")}</p>
      ) : (
        <>
          {attendance.summary.days.length > 1 ? (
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
                  {attendance.summary.days.map((day, index) => (
                    <tr key={day.dayId} className="border-b">
                      <th scope="row" className="py-1.5 text-start font-normal">
                        {t("attendance.dayLabel", {
                          number: String(index + 1),
                          date: shortDay(day.date),
                        })}
                      </th>
                      <td className="py-1.5 text-end tabular-nums">{format.number(day.present)}</td>
                      <td className="py-1.5 text-end tabular-nums">{percent(day.rate)}</td>
                    </tr>
                  ))}
                  <tr>
                    <th scope="row" className="py-1.5 text-start font-semibold">
                      {t("attendance.total")}
                    </th>
                    <td className="py-1.5 text-end font-semibold tabular-nums">
                      {format.number(attendance.summary.unique)}
                    </td>
                    <td className="py-1.5 text-end font-semibold tabular-nums">
                      {percent(attendance.summary.rate)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </Card>
          ) : null}
          <div
            className={cn(
              "grid grid-cols-1 gap-2.5",
              attendance.hourly.length > 1 && "lg:grid-cols-2",
            )}
          >
            {attendance.hourly.map((day, index) => {
              const peakHour = peakOf(day.hours.map((hour) => ({ ...hour, value: hour.count })));
              return (
                <Card key={day.dayId} className="rp-block gap-3 p-4">
                  <CardHeading
                    title={
                      attendance.hourly.length > 1
                        ? `${t("attendance.byHour")} · ${t("attendance.dayLabel", { number: String(index + 1), date: shortDay(day.date) })}`
                        : t("attendance.byHour")
                    }
                    meta={
                      peakHour
                        ? t("attendance.peak", {
                            hour: peakHour.label,
                            count: format.number(peakHour.count),
                          })
                        : null
                    }
                  />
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
              );
            })}
          </div>
          <BreakdownTable
            title={t("attendance.methods")}
            meta={t("attendance.duplicatesLine", {
              count: format.number(attendance.duplicates),
            })}
            rows={(
              [
                ["qr", t("attendance.methodQr")],
                ["manual", t("attendance.methodManual")],
                ["walk_in", t("attendance.methodWalkIn")],
              ] as const
            ).map(([method, label]) => ({
              key: method,
              label,
              count: attendance.methods[method],
              share: methodsTotal > 0 ? attendance.methods[method] / methodsTotal : null,
            }))}
            columns={[t("attendance.methods"), columns[1], columns[2]]}
            format={format}
          />
        </>
      )}
    </Section>
  ) : (
    // The upsell is for the organizer on screen, never for the PDF they hand out.
    <Section id="report-attendance" title={t("attendance.title")} data-rp-screen-only>
      <Card className="gap-3 p-4" data-testid="report-locked">
        <p className="inline-flex items-center gap-2 text-xs font-semibold">
          <LockIcon aria-hidden className="size-4" />
          {t("locked.badge")}
        </p>
        <h3 className="font-display text-h3">{t("locked.title")}</h3>
        <p className="text-small">{t("locked.body")}</p>
        <p className="text-small text-muted-foreground">{t("locked.manual")}</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          {offer}
          <Link
            href={{ pathname: "/organizer/events/[id]/options", params: { id: event.id } }}
            className={buttonVariants({ variant: "secondary", className: "self-start" })}
          >
            {t("locked.action")}
          </Link>
        </div>
      </Card>
    </Section>
  );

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
          {phaseLabel} · {t("generatedAt", { date: format.dateTime(now, "emailDateTime") })}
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
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="font-display text-h1">{t("title")}</h1>
            <p className="font-semibold wrap-break-word">
              <bdi>{event.title}</bdi>
              <span className="font-normal text-muted-foreground">
                {" · "}
                {format.dateTimeRange(event.startsAt, event.endsAt, "eventCardDate")}
              </span>
            </p>
            <p
              className="inline-flex items-center gap-2 text-small text-muted-foreground"
              data-testid="report-phase"
            >
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", PHASE_DOT[phase])} />
              <span>
                <span className="font-semibold text-foreground">{phaseLabel}</span>
                {" · "}
                {asOf}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <PrintButton
              eventId={event.id}
              locale={locale}
              label={t("savePdf")}
              failed={t("printFailed")}
            />
            <a
              href={exportHref}
              download
              className={cn(buttonVariants({ variant: "ghost", size: "md" }), "bg-card")}
            >
              <FileSpreadsheetIcon aria-hidden />
              {t("exportExcel")}
            </a>
          </div>
        </div>
      </div>

      {summary}
      {attendance ? (
        <>
          {attendanceSection}
          {registrationsSection}
          {breakdownSection}
        </>
      ) : (
        <>
          {registrationsSection}
          {breakdownSection}
          {attendanceSection}
        </>
      )}

      {paid ? null : (
        <p className="rp-print-only rp-print-footer">
          {t("footer", { appName: tCommon("appName") })}
        </p>
      )}
    </div>
  );
}
