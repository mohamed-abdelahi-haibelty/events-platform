import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";

import { DataTable, type DataTableColumn, ROW_LINK } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { getReviewLabels } from "@/features/organizers/components/review-labels";
import {
  REVIEW_SORTS,
  REVIEW_STATUSES,
  parseReviewQueueParams,
  reviewQueueQuery,
} from "@/features/organizers/lib/review-queue";
import {
  countOrganizersByStatus,
  listOrganizerQueue,
  listPendingNameRequests,
} from "@/features/organizers/review-queries";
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
  const [page, counts, nameRequests] = await Promise.all([
    listOrganizerQueue(params),
    countOrganizersByStatus(),
    listPendingNameRequests(),
  ]);
  const [labels, cities] = await Promise.all([getReviewLabels(), listCities()]);
  // Waiting ages are relative to the request.
  await connection();
  const now = new Date();
  const t = await getTranslations("admin.organizers");
  const format = getAppFormatter({ locale, timeZone: DEFAULT_TIME_ZONE });
  const cityName = new Map(cities.map((city) => [city.id, localizedName(city, locale)]));
  const tabs = {
    pending: t("tabs.pending"),
    approved: t("tabs.approved"),
    rejected: t("tabs.rejected"),
    suspended: t("tabs.suspended"),
  };
  const sortLabels = { oldest: t("oldest"), newest: t("newest") };
  const href = (changes: Parameters<typeof reviewQueueQuery>[1]) => ({
    pathname: "/admin/organizers" as const,
    query: reviewQueueQuery(params, changes),
  });
  const reviewHref = (row: Row) => ({
    pathname: "/admin/organizers/[id]" as const,
    params: { id: row.id },
  });
  const city = (row: Row) => (row.cityId ? (cityName.get(row.cityId) ?? "") : "");
  // Every row is in the current tab's status, so the count of documents says more.
  const documents = (row: Row) =>
    row.documentCount > 0 ? (
      t("documentCount", { count: row.documentCount })
    ) : (
      <span className="text-muted-foreground">{t("noDocuments")}</span>
    );
  const columns: DataTableColumn<Row>[] = [
    {
      key: "name",
      header: t("columns.name"),
      cell: (row) => (
        <Link
          href={reviewHref(row)}
          className={cn("font-bold underline-offset-4 hover:underline", ROW_LINK)}
        >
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
        <time
          dateTime={row.createdAt.toISOString()}
          title={format.dateTime(row.createdAt, "adminDateTime")}
        >
          {format.relativeTime(row.createdAt, now)}
        </time>
      ),
    },
    { key: "documents", header: t("columns.documents"), cell: documents },
  ];

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      {nameRequests.length ? (
        <Card className="gap-2 p-3 lg:p-4">
          <h2 className="text-body font-bold">{t("nameRequests")}</h2>
          <ul className="flex flex-col">
            {nameRequests.map((request) => (
              <li key={request.organizerId}>
                <Link
                  href={{
                    pathname: "/admin/organizers/[id]",
                    params: { id: request.organizerId },
                  }}
                  className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-sm text-sm font-semibold hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span>
                    {t.rich("nameRequestRow", {
                      current: request.currentName,
                      requested: request.name,
                      name: (chunks) => <bdi>{chunks}</bdi>,
                    })}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    {format.dateTime(request.createdAt, "adminDateTime")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={reviewHref}
        mobile={{
          title: (row) => row.name,
          subtitle: (row) =>
            [
              city(row),
              format.relativeTime(row.createdAt, now),
              row.documentCount > 0
                ? t("documentCount", { count: row.documentCount })
                : t("noDocuments"),
            ]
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
          value: params.sort,
          options: REVIEW_SORTS.map((sort) => ({
            value: sort,
            label: sortLabels[sort],
            href: href({ sort }),
          })),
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
