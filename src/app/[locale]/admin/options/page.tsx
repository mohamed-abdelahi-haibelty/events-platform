import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { DataTable, type DataTableColumn, ROW_LINK } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { getOptionLabels, OPTION_BADGE } from "@/features/options/components/option-labels";
import {
  listOptionQueue,
  QUEUE_TABS,
  type OptionQueueRow,
  type QueueTab,
} from "@/features/options/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link, type Href } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminOptions.list");
  return { title: t("title") };
}

const paramsSchema = z.object({
  tab: z.enum(QUEUE_TABS).catch("todo"),
  cursor: z.string().optional().catch(undefined),
});

/** Paid option requests by step; "to do" lists what waits for an administrator. */
export default async function AdminOptionsPage({
  searchParams,
}: PageProps<"/[locale]/admin/options">) {
  const raw = paramsSchema.parse(await searchParams);
  const params = { tab: raw.tab, cursor: parseKeysetCursor(raw.cursor) };
  const locale = (await getLocale()) as Locale;
  const page = await listOptionQueue(params, locale);
  const t = await getTranslations("adminOptions.list");
  const labels = await getOptionLabels(locale);
  const format = getAppFormatter({ locale });
  const tabs: Record<QueueTab, string> = {
    todo: t("tabs.todo"),
    active: t("tabs.active"),
    closed: t("tabs.closed"),
  };
  const href = (tab: QueueTab, cursor?: string) => ({
    pathname: "/admin/options" as const,
    query: { tab, ...(cursor ? { cursor } : {}) },
  });
  const rowHref = (row: OptionQueueRow): Href => ({
    pathname: "/admin/options/[id]",
    params: { id: row.id },
  });
  const badge = (row: OptionQueueRow) => (
    <StatusBadge status={OPTION_BADGE[row.status]} label={labels.statuses[row.status]} />
  );
  const columns: DataTableColumn<OptionQueueRow>[] = [
    {
      key: "event",
      header: t("columns.event"),
      cell: (row) => (
        <span className="flex flex-col gap-0.5">
          <Link
            href={rowHref(row)}
            className={cn("font-bold underline-offset-4 hover:underline", ROW_LINK)}
            dir="auto"
          >
            {row.eventTitle}
          </Link>
          <span className="text-xs text-muted-foreground">
            {format.dateTime(row.createdAt, "eventCardDate")}
          </span>
        </span>
      ),
    },
    {
      key: "organizer",
      header: t("columns.organizer"),
      cell: (row) => <span dir="auto">{row.organizerName}</span>,
    },
    { key: "option", header: t("columns.option"), cell: (row) => labels.names[row.option] },
    { key: "status", header: t("columns.status"), cell: badge },
    {
      key: "phone",
      header: t("columns.phone"),
      cell: (row) =>
        row.callbackPhone ? (
          <a
            href={`tel:${row.callbackPhone}`}
            dir="ltr"
            className="relative z-10 font-semibold tabular-nums"
          >
            {row.callbackPhone}
          </a>
        ) : (
          "—"
        ),
    },
  ];
  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={rowHref}
        mobile={{
          title: (row) => <span dir="auto">{row.eventTitle}</span>,
          subtitle: (row) => (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {badge(row)}
              <span dir="auto">{[labels.names[row.option], row.organizerName].join(" · ")}</span>
            </span>
          ),
        }}
        filters={{
          label: t("filters"),
          links: QUEUE_TABS.map((tab) => ({
            label: tabs[tab],
            href: href(tab),
            current: tab === params.tab,
          })),
        }}
        empty={t("empty")}
        pagination={{
          firstHref: params.cursor ? href(params.tab) : null,
          nextHref: page.next ? href(params.tab, encodeKeysetCursor(page.next)) : null,
          firstLabel: t("first"),
          nextLabel: t("next"),
        }}
      />
    </div>
  );
}
