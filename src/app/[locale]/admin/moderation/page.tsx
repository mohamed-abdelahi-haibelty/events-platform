import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { DataTable, type DataTableColumn } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import {
  EVENT_BADGE,
  eventStatusLabels,
} from "@/features/events/components/authoring/own-event-list";
import { reviewReason } from "@/features/events/lib/moderation";
import {
  MODERATION_TABS,
  moderationQueueQuery,
  parseModerationQueueParams,
} from "@/features/events/lib/moderation-queue";
import {
  countModerationTabs,
  listModerationQueue,
  type ModerationRow,
} from "@/features/events/moderation-queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.moderation");
  return { title: t("title") };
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
  const t = await getTranslations("admin.moderation");
  const cityName = new Map(cities.map((city) => [city.id, localizedName(city, locale)]));
  const tabs = {
    review: t("tabs.review"),
    published: t("tabs.published"),
    rejected: t("tabs.rejected"),
    cancelled: t("tabs.cancelled"),
    archived: t("tabs.archived"),
  };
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
    return params.tab === "review" && reason ? (
      <StatusBadge status={reason === "submitted" ? "pending" : "draft"} label={reasons[reason]} />
    ) : (
      <StatusBadge status={EVENT_BADGE[row.status]} label={statuses[row.status]} />
    );
  };
  const columns: DataTableColumn<ModerationRow>[] = [
    {
      key: "event",
      header: t("columns.event"),
      cell: (row) => (
        <Link
          href={reviewHref(row)}
          className="font-bold underline-offset-4 hover:underline"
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
        <time dateTime={row.startsAt.toISOString()} className="tabular-nums">
          {date(row)}
        </time>
      ),
    },
    { key: "city", header: t("columns.city"), cell: city },
    {
      key: "state",
      header: params.tab === "review" ? t("columns.reason") : t("columns.status"),
      cell: state,
    },
  ];
  const format = getAppFormatter({ locale, timeZone: "UTC" });

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="text-sm text-muted-foreground">{t("subtitle", { count: counts.review })}</p>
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
              <span>{[organizer(row), date(row), city(row)].filter(Boolean).join(" · ")}</span>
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
