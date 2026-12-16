import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { DataTable, ROW_LINK, type DataTableColumn } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import {
  EVENT_BADGE,
  eventStatusLabels,
} from "@/features/events/components/authoring/own-event-list";
import {
  claimState,
  parseSeededListParams,
  SEEDED_TABS,
  seededDestination,
  seededListQuery,
  type ClaimState,
} from "@/features/events/lib/seeded-list";
import {
  countSeededEvents,
  listSeededEvents,
  type SeededRow,
} from "@/features/events/seeded-queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { listCities } from "@/features/taxonomy/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link, type Href } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("seededEvents.list");
  return { title: t("title") };
}

/**
 * Events added by the platform: their state, claim and number of registrations (a count
 * only), upcoming ones first. The "pending" tab is the claims queue.
 */
export default async function AdminSeededEventsPage({
  searchParams,
}: PageProps<"/[locale]/admin/events">) {
  const params = parseSeededListParams(await searchParams);
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("seededEvents.list");
  const tButton = await getTranslations("seededEvents.button.modes");
  const [page, counts, cities, statusLabels] = await Promise.all([
    listSeededEvents(params, locale),
    countSeededEvents(params.when),
    listCities(),
    eventStatusLabels(),
  ]);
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
  // What opening a row does: the three destinations are different screens.
  const actions = {
    claim: t("action.claim"),
    moderation: t("action.moderation"),
    editor: t("action.editor"),
    closed: t("action.moderation"),
  };
  const href = (changes: Parameters<typeof seededListQuery>[1]) => ({
    pathname: "/admin/events" as const,
    query: seededListQuery(params, changes),
  });
  // A waiting claim is examined first; a claimed event is its organizer's (moderation view).
  const rowHref = (row: SeededRow): Href =>
    row.pendingClaimId
      ? { pathname: "/admin/claims/[id]", params: { id: row.pendingClaimId } }
      : seededDestination(row) === "moderation"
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
  const status = (row: SeededRow) => (
    <StatusBadge status={EVENT_BADGE[row.status]} label={statusLabels[row.status]} />
  );
  // Only a waiting claim asks for work, so only it wears a badge.
  const claim = (row: SeededRow) => {
    const state = claimState(row);
    return state === "pending" ? (
      <Badge variant="warning">{claimLabels.pending}</Badge>
    ) : (
      <span className={state === "unclaimed" ? "text-muted-foreground" : undefined}>
        {claimLabels[state]}
      </span>
    );
  };
  const registrations = (row: SeededRow) =>
    row.ctaMode === "register"
      ? t("registrations", { count: row.registeredCount })
      : modes[row.ctaMode];
  const columns: DataTableColumn<SeededRow>[] = [
    {
      key: "event",
      header: t("columns.event"),
      cell: (row) => (
        <span className="flex max-w-96 flex-col gap-0.5 whitespace-normal">
          <Link
            href={rowHref(row)}
            className={cn("font-bold wrap-anywhere underline-offset-4 hover:underline", ROW_LINK)}
            dir="auto"
          >
            {row.title}
          </Link>
          <span className="text-xs text-muted-foreground">{when(row)}</span>
        </span>
      ),
    },
    { key: "status", header: t("columns.status"), cell: status },
    { key: "claim", header: t("columns.claim"), cell: claim },
    {
      key: "registered",
      header: t("columns.registered"),
      cell: (row) =>
        row.ctaMode === "register" ? (
          <span className="tabular-nums">{format.number(row.registeredCount, "integer")}</span>
        ) : (
          <span className="text-muted-foreground">{modes[row.ctaMode]}</span>
        ),
    },
    {
      key: "action",
      header: t("columns.action"),
      cell: (row) => <span className="font-semibold">{actions[seededDestination(row)]}</span>,
    },
  ];
  const narrowed = Boolean(params.q) || params.tab !== "all" || params.when !== "upcoming";
  const empties = {
    all: t("emptyTab.all"),
    pending: t("emptyTab.pending"),
    unclaimed: t("emptyTab.unclaimed"),
    claimed: t("emptyTab.claimed"),
  };
  const empty = params.q
    ? t("emptySearch", { query: params.q })
    : counts.total === 0
      ? t("empty")
      : params.when === "past" && params.tab !== "pending"
        ? t("emptyPast")
        : empties[params.tab];

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader
          title={t("title")}
          titleClassName="text-balance"
          className="flex-wrap"
          action={
            <Link href="/admin/events/new" className={buttonVariants({ size: "md" })}>
              <PlusIcon aria-hidden />
              {t("add")}
            </Link>
          }
        />
        <p className="max-w-3xl text-sm text-muted-foreground">{t("intro")}</p>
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
            <span className="flex flex-col gap-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {status(row)}
                {claim(row)}
              </span>
              <span>{[when(row), registrations(row)].join(" · ")}</span>
              <span className="font-semibold text-foreground">
                {actions[seededDestination(row)]}
              </span>
            </span>
          ),
        }}
        filters={{
          label: t("filters"),
          links: SEEDED_TABS.map((tab) => ({
            label: tabs[tab],
            href: href({ tab }),
            current: tab === params.tab,
            count: format.number(counts[tab], "integer"),
            waiting: tab === "pending" && counts.pending > 0,
          })),
        }}
        // The claims queue shows every waiting claim, on past events too.
        moreFilters={(params.tab === "pending" ? [] : [params.when]).map((current) => ({
          label: t("when"),
          links: [
            {
              label: t("upcoming"),
              href: href({ when: "upcoming" }),
              current: current === "upcoming",
            },
            { label: t("past"), href: href({ when: "past" }), current: current === "past" },
          ],
        }))}
        search={{
          action: getPathname({ href: "/admin/events", locale }),
          keep: seededListQuery(params, { q: null }),
          defaultValue: params.q ?? "",
          label: t("search"),
          placeholder: t("search"),
          submitLabel: t("searchButton"),
        }}
        empty={empty}
        emptyAction={narrowed ? { href: "/admin/events", label: t("seeAll") } : null}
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
