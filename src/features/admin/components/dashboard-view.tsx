import { ChevronRightIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { LinkPills } from "@/components/admin/data-table";
import { ColumnChart, LineChart } from "@/components/charts";
import { Stat } from "@/components/stat";
import { Card } from "@/components/ui/card";
import type { AdminQueueCount, AdminQueueKey } from "@/lib/admin/queues";
import { DASHBOARD, type DashboardPeriod, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

import type { DashboardStats } from "../dashboard-queries";

type Formatter = ReturnType<typeof getAppFormatter>;
type Breakdown = DashboardStats["breakdowns"]["city"];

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
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="font-display text-h2">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="gap-1 px-4 py-3.5">
      <p className="text-xs font-semibold">{label}</p>
      <p className="font-display text-stat tabular-nums">{value}</p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </Card>
  );
}

/** Ranked names with a bar and their count; the rest summed on a last line. */
function RankedList({
  title,
  rows,
  other,
  otherLabel,
  empty,
  format,
}: {
  title: string;
  rows: { key: string; label: string; count: number }[];
  other: number;
  otherLabel: string;
  empty: string;
  format: Formatter;
}) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <Card className="gap-3 p-4">
      <h3 className="font-display text-h3">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-small text-muted-foreground">{empty}</p>
      ) : (
        <ol className="flex flex-col gap-2 text-small">
          {rows.map((row) => (
            <li
              key={row.key}
              className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-2"
            >
              <span className="wrap-break-word">
                <bdi>{row.label}</bdi>
              </span>
              <span className="h-2.5 rounded-full bg-muted" aria-hidden>
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${(row.count / max) * 100}%` }}
                />
              </span>
              <span className="text-end tabular-nums">{format.number(row.count)}</span>
            </li>
          ))}
          {other > 0 ? (
            <li className="flex justify-between gap-2 text-muted-foreground">
              <span>{otherLabel}</span>
              <span className="tabular-nums">{format.number(other)}</span>
            </li>
          ) : null}
        </ol>
      )}
    </Card>
  );
}

const PERIOD_KEYS = {
  "7": "days7",
  "30": "days30",
  "90": "days90",
  all: "all",
} as const satisfies Record<DashboardPeriod, string>;

export async function DashboardView({
  stats,
  queues,
  locale,
}: {
  stats: DashboardStats;
  queues: AdminQueueCount[];
  locale: Locale;
}) {
  const t = await getTranslations("admin.dashboard");
  const tQueues = await getTranslations("admin.queues");
  const tOverview = await getTranslations("admin.overview");
  const format = getAppFormatter({ locale });
  const number = (value: number) => format.number(value);
  const shortDay = (date: string) => format.dateTime(dayDate(date), "eventCardDate");
  const queueLabels: Record<AdminQueueKey, string> = {
    organizers: tQueues("organizers"),
    moderation: tQueues("moderation"),
    claims: tQueues("claims"),
    options: tQueues("options"),
    support: tQueues("support"),
    followUps: tQueues("followUps"),
    dataRequests: tQueues("dataRequests"),
    dataRequestsDue: tQueues("dataRequestsDue"),
  };
  const periodLabels = {
    days7: t("periods.days7"),
    days30: t("periods.days30"),
    days90: t("periods.days90"),
    all: t("periods.all"),
  };
  const period = periodLabels[PERIOD_KEYS[stats.period]];
  const { events, accounts, registrations, attendance, trends, breakdowns, operations } = stats;
  const statusLabels = {
    draft: t("statuses.draft"),
    submitted: t("statuses.submitted"),
    published: t("statuses.published"),
    rejected: t("statuses.rejected"),
    cancelled: t("statuses.cancelled"),
    archived: t("statuses.archived"),
  };
  const named = (breakdown: Breakdown, none: string) =>
    breakdown.items.map((item) => ({ key: item.key, label: item.name ?? none, count: item.count }));
  const chart = (points: DashboardStats["trends"]["registrationsPerDay"]) =>
    points.map((point) => ({ key: point.date, label: shortDay(point.date), value: point.count }));
  const range = (points: DashboardStats["trends"]["registrationsPerDay"]) => ({
    from: shortDay(points[0]?.date ?? stats.computedAt.slice(0, 10)),
    to: shortDay(points.at(-1)?.date ?? stats.computedAt.slice(0, 10)),
  });
  const cron = operations.lastCronRun;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <LinkPills
          onPage
          label={t("periodLabel")}
          links={DASHBOARD.periods.map((value) => ({
            label: periodLabels[PERIOD_KEYS[value]],
            href: {
              pathname: "/admin",
              query: value === DASHBOARD.defaultPeriod ? {} : { period: value },
            },
            current: value === stats.period,
          }))}
        />
        <p className="text-xs text-muted-foreground">
          {t("computedAt", { at: format.dateTime(new Date(stats.computedAt), "adminDateTime") })}
        </p>
      </div>

      <Section id="dashboard-headline" title={t("headline.title")}>
        <div className="grid grid-cols-2 gap-gutter lg:grid-cols-4 lg:gap-4">
          <Stat label={t("headline.published")} value={number(events.byStatus.published ?? 0)} />
          <Figure label={t("headline.upcoming")} value={number(events.upcoming)} />
          <Figure label={t("headline.past")} value={number(events.past)} />
          <Figure
            label={t("headline.publishedInPeriod")}
            value={number(events.publishedInPeriod)}
            note={period}
          />
          <Stat
            tone="lime"
            label={t("headline.participants")}
            value={number(accounts.participants)}
          />
          <Figure
            label={t("headline.newAccounts")}
            value={number(accounts.newInPeriod)}
            note={period}
          />
          <Figure
            label={t("headline.organizersApproved")}
            value={number(accounts.organizersApproved)}
          />
          <Figure
            label={t("headline.organizersPending")}
            value={number(accounts.organizersPending)}
          />
          <Figure
            label={t("headline.confirmed")}
            value={number(registrations.confirmed)}
            note={period}
          />
          <Figure
            label={t("headline.cancelled")}
            value={number(registrations.cancelled)}
            note={period}
          />
          <Figure
            label={t("headline.checkIns")}
            value={number(attendance.checkIns)}
            note={period}
          />
          <Figure
            label={t("headline.attendanceRate")}
            value={attendance.rate === null ? t("none") : format.number(attendance.rate, "percent")}
            note={t("headline.attendanceEvents", { count: attendance.events })}
          />
        </div>
        <p className="text-xs text-muted-foreground">{t("headline.attendanceDefinition")}</p>
        <Card className="gap-2 p-4">
          <h3 className="font-display text-h3">{t("headline.byStatus")}</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-small sm:grid-cols-3">
            {(Object.keys(statusLabels) as (keyof typeof statusLabels)[]).map((status) => (
              <div key={status} className="flex justify-between gap-2">
                <dt>{statusLabels[status]}</dt>
                <dd className="tabular-nums">{number(events.byStatus[status] ?? 0)}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </Section>

      <Section id="dashboard-trends" title={t("trends.title")}>
        <div className="grid grid-cols-1 gap-gutter lg:grid-cols-3 lg:gap-4">
          <Card className="gap-3 p-4">
            <h3 className="font-display text-h3">{t("trends.registrations")}</h3>
            <LineChart
              points={chart(trends.registrationsPerDay)}
              description={t("trends.registrationsChart", range(trends.registrationsPerDay))}
              dataLabel={t("showData")}
              columns={[t("trends.day"), t("trends.count")]}
              formatValue={number}
            />
          </Card>
          <Card className="gap-3 p-4">
            <h3 className="font-display text-h3">{t("trends.accounts")}</h3>
            <LineChart
              points={chart(trends.accountsPerDay)}
              description={t("trends.accountsChart", range(trends.accountsPerDay))}
              dataLabel={t("showData")}
              columns={[t("trends.day"), t("trends.count")]}
              formatValue={number}
            />
          </Card>
          <Card className="gap-3 p-4">
            <h3 className="font-display text-h3">{t("trends.published")}</h3>
            <ColumnChart
              points={chart(trends.publishedPerWeek)}
              description={t("trends.publishedChart", range(trends.publishedPerWeek))}
              dataLabel={t("showData")}
              columns={[t("trends.week"), t("trends.count")]}
              formatValue={number}
            />
          </Card>
        </div>
      </Section>

      <Section id="dashboard-breakdowns" title={t("breakdowns.title")}>
        <div className="grid grid-cols-1 gap-gutter lg:grid-cols-2 lg:gap-4">
          <RankedList
            title={t("breakdowns.city")}
            rows={named(breakdowns.city, t("breakdowns.online"))}
            other={breakdowns.city.other}
            otherLabel={t("breakdowns.other")}
            empty={t("breakdowns.empty")}
            format={format}
          />
          <RankedList
            title={t("breakdowns.domain")}
            rows={named(breakdowns.domain, t("breakdowns.unset"))}
            other={breakdowns.domain.other}
            otherLabel={t("breakdowns.other")}
            empty={t("breakdowns.empty")}
            format={format}
          />
          <RankedList
            title={t("breakdowns.type")}
            rows={named(breakdowns.type, t("breakdowns.unset"))}
            other={breakdowns.type.other}
            otherLabel={t("breakdowns.other")}
            empty={t("breakdowns.empty")}
            format={format}
          />
          <RankedList
            title={t("breakdowns.topEvents", { period })}
            rows={stats.topEvents.map((event) => ({
              key: event.eventId,
              label: event.title,
              count: event.count,
            }))}
            other={0}
            otherLabel={t("breakdowns.other")}
            empty={t("breakdowns.noRegistrations")}
            format={format}
          />
        </div>
      </Section>

      <Section id="dashboard-queues" title={t("queues")}>
        <div className="grid grid-cols-1 gap-gutter lg:grid-cols-3 lg:gap-4">
          {queues.map((queue) => {
            const card = (
              <Card tone={queue.count > 0 ? "lime" : "default"} className="gap-1 px-4 py-3.5">
                <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                  {queueLabels[queue.key]}
                  {queue.path ? (
                    <ChevronRightIcon aria-hidden className="size-4.5 rtl:-scale-x-100" />
                  ) : null}
                </span>
                <span className="font-display text-stat tabular-nums">{number(queue.count)}</span>
                <span className="text-xs font-semibold">
                  {queue.key === "dataRequests"
                    ? t("overdue", { count: stats.dataRequestsOverdue })
                    : tOverview("waiting", { count: queue.count })}
                </span>
              </Card>
            );
            return queue.path ? (
              <Link
                key={queue.key}
                href={queue.path}
                className="rounded-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {card}
              </Link>
            ) : (
              <div key={queue.key}>{card}</div>
            );
          })}
        </div>
      </Section>

      <Section id="dashboard-operations" title={t("operations.title")}>
        <Card className="gap-2 p-4">
          <dl className="grid gap-x-6 gap-y-2 text-small sm:grid-cols-2">
            {[
              [t("operations.emailSentToday"), number(operations.emailSentToday)],
              [t("operations.emailQueued"), number(operations.emailQueued)],
              [
                t("operations.oldestQueued"),
                operations.oldestQueuedMinutes === null
                  ? t("none")
                  : t("operations.minutes", { count: operations.oldestQueuedMinutes }),
              ],
              [
                t("operations.lastCron"),
                cron
                  ? t("operations.cronSummary", {
                      at: format.dateTime(new Date(cron.at), "adminDateTime"),
                      steps: cron.steps,
                      failed: cron.failed.length,
                    })
                  : t("operations.cronNever"),
              ],
              [t("operations.optionsActive"), number(operations.optionsActive)],
              [t("operations.duplicateScans", { period }), number(operations.duplicateScans)],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 border-b border-border py-1.5">
                <dt>{label}</dt>
                <dd className="text-end font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {cron && cron.failed.length > 0 ? (
            <p className="text-xs font-semibold text-destructive">
              {t("operations.cronFailed", { steps: cron.failed.join(", ") })}
            </p>
          ) : null}
        </Card>
      </Section>
    </div>
  );
}
