import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { DataTable, type DataTableColumn } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  claimState,
  parseSeededListParams,
  SEEDED_TABS,
  seededListQuery,
  type ClaimState,
} from "@/features/events/lib/seeded-list";
import { listSeededEvents, type SeededRow } from "@/features/events/seeded-queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link, type Href } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("seededEvents.list");
  return { title: t("title") };
}

const CLAIM_BADGE = { unclaimed: "draft", pending: "pending", claimed: "approved" } as const;

/**
 * Events added by the platform, with their source, main button, claim state and number
 * of registrations (a count only). The "pending" tab is the claims queue.
 */
export default async function AdminSeededEventsPage({
  searchParams,
}: PageProps<"/[locale]/admin/events">) {
  const params = parseSeededListParams(await searchParams);
  const locale = (await getLocale()) as Locale;
  const page = await listSeededEvents(params, locale);
  const cities = await listCities();
  const t = await getTranslations("seededEvents.list");
  const tButton = await getTranslations("seededEvents.button.modes");
  const modes = {
    register: tButton("register"),
    external_link: tButton("external_link"),
    contact: tButton("contact"),
    none: tButton("none"),
  };
  const cityName = new Map(cities.map((city) => [city.id, localizedName(city, locale)]));
  const claimLabels: Record<ClaimState, string> = {
    unclaimed: t("claim.unclaimed"),
    pending: t("claim.pending"),
    claimed: t("claim.claimed"),
  };
  const tabs = {
    all: t("tabs.all"),
    pending: t("tabs.pending"),
    unclaimed: t("tabs.unclaimed"),
    claimed: t("tabs.claimed"),
  };
  const href = (changes: Parameters<typeof seededListQuery>[1]) => ({
    pathname: "/admin/events" as const,
    query: seededListQuery(params, changes),
  });
  // A waiting claim is examined first; a claimed event is its organizer's (moderation view).
  const rowHref = (row: SeededRow): Href =>
    row.pendingClaimId
      ? { pathname: "/admin/claims/[id]", params: { id: row.pendingClaimId } }
      : row.organizerId
        ? { pathname: "/admin/moderation/[id]", params: { id: row.id } }
        : { pathname: "/admin/events/[id]", params: { id: row.id } };
  const format = getAppFormatter({ locale, timeZone: "UTC" });
  const when = (row: SeededRow) =>
    [
      getAppFormatter({ locale, timeZone: row.timezone }).dateTime(row.startsAt, "eventCardDate"),
      row.isOnline ? null : row.cityId ? cityName.get(row.cityId) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  const claim = (row: SeededRow) => {
    const state = claimState(row);
    return <StatusBadge status={CLAIM_BADGE[state]} label={claimLabels[state]} />;
  };
  const mode = (row: SeededRow) => (
    <span className="inline-flex h-6 items-center rounded-full bg-muted px-2.5 text-xs font-bold whitespace-nowrap">
      {modes[row.ctaMode]}
    </span>
  );
  const columns: DataTableColumn<SeededRow>[] = [
    {
      key: "event",
      header: t("columns.event"),
      cell: (row) => (
        <span className="flex flex-col gap-0.5">
          <Link
            href={rowHref(row)}
            className="font-bold underline-offset-4 hover:underline"
            dir="auto"
          >
            {row.title}
          </Link>
          <span className="text-xs text-muted-foreground">{when(row)}</span>
        </span>
      ),
    },
    {
      key: "source",
      header: t("columns.source"),
      cell: (row) => <span dir="auto">{row.sourceLabel}</span>,
    },
    { key: "button", header: t("columns.button"), cell: mode },
    { key: "claim", header: t("columns.claim"), cell: claim },
    {
      key: "registered",
      header: t("columns.registered"),
      className: "text-end",
      cell: (row) =>
        row.ctaMode === "register" ? (
          <span className="tabular-nums">{format.number(row.registeredCount, "integer")}</span>
        ) : (
          "—"
        ),
    },
  ];

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader
          title={t("title")}
          action={
            <Link
              href="/admin/events/new"
              className={cn(buttonVariants({ size: "md" }), "max-lg:size-11 max-lg:px-0")}
            >
              <PlusIcon aria-hidden />
              <span className="max-lg:sr-only">{t("add")}</span>
            </Link>
          }
        />
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={rowHref}
        mobile={{
          title: (row) => <span dir="auto">{row.title}</span>,
          subtitle: (row) => (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {claim(row)}
              <span>{[modes[row.ctaMode], when(row)].join(" · ")}</span>
            </span>
          ),
        }}
        filters={{
          label: t("filters"),
          links: SEEDED_TABS.map((tab) => ({
            label: tabs[tab],
            href: href({ tab }),
            current: tab === params.tab,
          })),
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
