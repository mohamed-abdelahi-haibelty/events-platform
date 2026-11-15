import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { DataTable, type DataTableColumn } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { getReviewLabels } from "@/features/organizers/components/review-labels";
import {
  REVIEW_STATUSES,
  parseReviewQueueParams,
  reviewQueueQuery,
} from "@/features/organizers/lib/review-queue";
import { countOrganizersByStatus, listOrganizerQueue } from "@/features/organizers/review-queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.organizers");
  return { title: t("title") };
}

type Row = Awaited<ReturnType<typeof listOrganizerQueue>>["rows"][number];

export default async function AdminOrganizersPage({
  searchParams,
}: PageProps<"/[locale]/admin/organizers">) {
  const params = parseReviewQueueParams(await searchParams);
  const locale = (await getLocale()) as Locale;
  // Authorized reads first: reference data is read only inside an admin request.
  const [page, counts] = await Promise.all([listOrganizerQueue(params), countOrganizersByStatus()]);
  const [labels, cities] = await Promise.all([getReviewLabels(), listCities()]);
  const t = await getTranslations("admin.organizers");
  const format = getAppFormatter({ locale, timeZone: DEFAULT_TIME_ZONE });
  const cityName = new Map(cities.map((city) => [city.id, localizedName(city, locale)]));
  const tabs = {
    pending: t("tabs.pending"),
    approved: t("tabs.approved"),
    rejected: t("tabs.rejected"),
    suspended: t("tabs.suspended"),
  };
  const href = (changes: Parameters<typeof reviewQueueQuery>[1]) => ({
    pathname: "/admin/organizers" as const,
    query: reviewQueueQuery(params, changes),
  });
  const reviewHref = (row: Row) => ({
    pathname: "/admin/organizers/[id]" as const,
    params: { id: row.id },
  });
  const city = (row: Row) => (row.cityId ? (cityName.get(row.cityId) ?? "") : "");
  const columns: DataTableColumn<Row>[] = [
    {
      key: "name",
      header: t("columns.name"),
      cell: (row) => (
        <Link href={reviewHref(row)} className="font-bold underline-offset-4 hover:underline">
          {row.name}
        </Link>
      ),
    },
    { key: "city", header: t("columns.city"), cell: city },
    {
      key: "type",
      header: t("columns.type"),
      cell: (row) => (row.organizationType ? labels.types[row.organizationType] : ""),
    },
    {
      key: "submitted",
      header: t("columns.submitted"),
      cell: (row) => (
        <time dateTime={row.createdAt.toISOString()} className="tabular-nums">
          {format.dateTime(row.createdAt, "adminDateTime")}
        </time>
      ),
    },
    {
      key: "status",
      header: t("columns.status"),
      cell: (row) => <StatusBadge status={row.status} label={labels.statuses[row.status]} />,
    },
  ];

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={reviewHref}
        mobile={{
          title: (row) => row.name,
          subtitle: (row) =>
            [city(row), format.dateTime(row.createdAt, "adminDateTime")]
              .filter(Boolean)
              .join(" · "),
        }}
        filters={{
          label: t("filters"),
          links: REVIEW_STATUSES.map((status) => ({
            label: tabs[status],
            href: href({ status }),
            current: status === params.status,
            count: format.number(counts[status], "integer"),
          })),
        }}
        sort={{
          label: t("sort"),
          links: [
            {
              label: t("oldest"),
              href: href({ sort: "oldest" }),
              current: params.sort === "oldest",
            },
            {
              label: t("newest"),
              href: href({ sort: "newest" }),
              current: params.sort === "newest",
            },
          ],
        }}
        search={{
          action: `/${locale}/admin/organizers`,
          label: t("searchLabel"),
          placeholder: t("searchPlaceholder"),
          submitLabel: t("searchSubmit"),
          defaultValue: params.q,
          keep: Object.fromEntries(
            Object.entries(reviewQueueQuery(params, { q: "" })).filter(([key]) => key !== "q"),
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
