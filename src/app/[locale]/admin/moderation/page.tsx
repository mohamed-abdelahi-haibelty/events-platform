import { cn } from "@/lib/utils";
import { AlarmClockIcon, CalendarClockIcon, SparklesIcon } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";

import { DataTable, type DataTableColumn, ROW_LINK } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import {
  EVENT_BADGE,
  eventStatusLabels,
} from "@/features/events/components/authoring/own-event-list";
import { reviewReason } from "@/features/events/lib/moderation";
import {
  MODERATION_SORTS,
  MODERATION_TABS,
  moderationQueueQuery,
  parseModerationQueueParams,
  startUrgency,
} from "@/features/events/lib/moderation-queue";
import {
  countModerationTabs,
  listModerationQueue,
  type ModerationRow,
} from "@/features/events/moderation-queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import { ADMIN, DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.moderation");
  return { title: t("title") };
}

/** Why an event waits: its own tones, not an organizer status's. */
function ReasonBadge({ reason, label }: { reason: "submitted" | "changed"; label: string }) {
  const Icon = reason === "submitted" ? SparklesIcon : CalendarClockIcon;
  return (
    <span
      className={
        reason === "submitted"
          ? "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-full bg-brand-sky px-2.5 text-xs font-bold whitespace-nowrap"
          : "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-full bg-brand-peach px-2.5 text-xs font-bold whitespace-nowrap"
      }
    >
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}

export default async function AdminModerationPage({
  searchParams,
}: PageProps<"/[locale]/admin/moderation">) {
  const params = parseModerationQueueParams(await searchParams);
  const locale = (await getLocale()) as Locale;
  // Authorized reads first: reference data is read only inside an admin request.
  const [page, counts] = await Promise.all([
    listModerationQueue(params, locale),
    countModerationTabs(),
  ]);
  const [statuses, cities] = await Promise.all([eventStatusLabels(), listCities()]);
  // Waiting times and the "starts soon" flag are relative to the request.
  await connection();
  const now = new Date();
  const isReview = params.tab === "review";
  const t = await getTranslations("admin.moderation");
  const cityName = new Map(cities.map((city) => [city.id, localizedName(city, locale)]));
  const tabs = {
    review: t("tabs.review"),
    published: t("tabs.published"),
    rejected: t("tabs.rejected"),
    cancelled: t("tabs.cancelled"),
    archived: t("tabs.archived"),
  };
  const format = getAppFormatter({ locale, timeZone: DEFAULT_TIME_ZONE });
  const count = counts[params.tab];
  const subtitles = {
    review: t("subtitles.review", { count }),
    published: t("subtitles.published", { count }),
    rejected: t("subtitles.rejected", { count }),
    cancelled: t("subtitles.cancelled", { count }),
    archived: t("subtitles.archived", { count }),
  };
  const sortLabels = { waiting: t("sorts.waiting"), soonest: t("sorts.soonest") };
  const reasons = { submitted: t("reasons.submitted"), changed: t("reasons.changed") };
  const href = (changes: Parameters<typeof moderationQueueQuery>[1]) => ({
    pathname: "/admin/moderation" as const,
    query: moderationQueueQuery(params, changes),
  });
  const reviewHref = (row: ModerationRow) => ({
    pathname: "/admin/moderation/[id]" as const,
    params: { id: row.id },
  });
  // Each event's date in its own time zone, as the organizer entered it.
  const date = (row: ModerationRow) =>
    getAppFormatter({ locale, timeZone: row.timezone }).dateTime(row.startsAt, "eventCardDate");
  const city = (row: ModerationRow) =>
    row.isOnline ? t("online") : row.cityId ? (cityName.get(row.cityId) ?? "") : "";
  const organizer = (row: ModerationRow) =>
    row.organizerName ?? row.sourceLabel ?? t("noOrganizer");
  const state = (row: ModerationRow) => {
    const reason = reviewReason({
      status: row.status,
      recheckPending: row.recheckRequestedAt !== null,
    });
    return isReview && reason ? (
      <ReasonBadge reason={reason} label={reasons[reason]} />
    ) : (
      <StatusBadge status={EVENT_BADGE[row.status]} label={statuses[row.status]} />
    );
  };
  const urgencyLabels = {
    soon: t("urgency.soon", { hours: String(ADMIN.urgentStartHours) }),
    started: t("urgency.started"),
  };
  // Only a waiting event is urgent: a published one has already been decided.
  const urgency = (row: ModerationRow) => {
    const flag = isReview ? startUrgency(row.startsAt, now) : null;
    return flag ? (
      <span className="inline-flex items-center gap-1 text-xs font-bold text-destructive">
        <AlarmClockIcon aria-hidden className="size-3.5" />
        {urgencyLabels[flag]}
      </span>
    ) : null;
  };
  const columns: DataTableColumn<ModerationRow>[] = [
    {
      key: "event",
      header: t("columns.event"),
      cell: (row) => (
        <Link
          href={reviewHref(row)}
          className={cn("font-bold underline-offset-4 hover:underline", ROW_LINK)}
          dir="auto"
        >
          {row.title}
        </Link>
      ),
    },
    { key: "organizer", header: t("columns.organizer"), cell: organizer },
    {
      key: "date",
      header: t("columns.date"),
      cell: (row) => (
        <span className="flex flex-col gap-0.5">
          <time dateTime={row.startsAt.toISOString()} className="tabular-nums">
            {date(row)}
          </time>
          {urgency(row)}
        </span>
      ),
    },
    {
      key: "waiting",
      header: isReview ? t("columns.sent") : t("columns.updated"),
      cell: (row) => (
        <time
          dateTime={row.waitingSince.toISOString()}
          title={format.dateTime(row.waitingSince, "adminDateTime")}
        >
          {format.relativeTime(row.waitingSince, now)}
        </time>
      ),
    },
    { key: "city", header: t("columns.city"), cell: city },
    {
      key: "state",
      header: isReview ? t("columns.reason") : t("columns.status"),
      cell: state,
    },
  ];

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="text-sm text-muted-foreground">{subtitles[params.tab]}</p>
      </div>
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={reviewHref}
        mobile={{
          title: (row) => <span dir="auto">{row.title}</span>,
          subtitle: (row) => (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {state(row)}
              {urgency(row)}
              <span>
                {[
                  organizer(row),
                  date(row),
                  city(row),
                  isReview
                    ? t("sentAgo", { ago: format.relativeTime(row.waitingSince, now) })
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          ),
        }}
        filters={{
          label: t("filters"),
          links: MODERATION_TABS.map((tab) => ({
            label: tabs[tab],
            href: href({ tab }),
            current: tab === params.tab,
            count: format.number(counts[tab], "integer"),
          })),
        }}
        {...(isReview
          ? {
              sort: {
                label: t("sort"),
                value: params.sort,
                options: MODERATION_SORTS.map((sort) => ({
                  value: sort,
                  label: sortLabels[sort],
                  href: href({ sort }),
                })),
              },
            }
          : {})}
        search={{
          action: `/${locale}/admin/moderation`,
          label: t("searchLabel"),
          placeholder: t("searchPlaceholder"),
          submitLabel: t("searchSubmit"),
          defaultValue: params.q,
          keep: Object.fromEntries(
            Object.entries(moderationQueueQuery(params, { q: "" })).filter(([key]) => key !== "q"),
          ),
        }}
        empty={t("empty")}
        pagination={{
          firstHref: params.cursor ? href({}) : null,
          nextHref: page.next ? href({ cursor: page.next }) : null,
          firstLabel: t("first"),
          nextLabel: t("next"),
        }}
      />
    </div>
  );
}
