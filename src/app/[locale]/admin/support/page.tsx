import { ChevronDownIcon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { CallButton, CallCell, type Callee } from "@/components/admin/call-links";
import {
  DataTable,
  LinkPills,
  type DataTableColumn,
  type DataTableFilterGroup,
  ROW_LINK,
} from "@/components/admin/data-table";
import { getWaitLabels } from "@/components/admin/wait-labels";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatPhoneForDisplay } from "@/features/profile/lib/phone";
import { getSupportLabels, SUPPORT_BADGE } from "@/features/support/components/support-labels";
import {
  defaultSort,
  isCallLate,
  SUPPORT_SORTS,
  SUPPORT_TABS,
  supportParamsSchema,
  supportQuery,
  type SupportParams,
  type SupportSort,
  type SupportTab,
} from "@/features/support/lib/list";
import {
  isFollowUpDue,
  isOpenStatus,
  SUPPORT_KINDS,
  type SupportStatus,
} from "@/features/support/lib/status";
import {
  countSupportRequests,
  listSupportBoard,
  listSupportOwners,
  listSupportRequests,
  type SupportCardRow,
} from "@/features/support/queries";
import { agencyToday } from "@/lib/agency-day";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link, type Href } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminSupport.list");
  return { title: t("title") };
}

/**
 * The support pipeline. The list opens on what is left to do, whoever has waited longest
 * first, with the number to call; the board shows the stages side by side on a computer.
 */
export default async function AdminSupportPage({
  searchParams,
}: PageProps<"/[locale]/admin/support">) {
  const params = supportParamsSchema.parse(await searchParams);
  const filters = { kind: params.kind ?? null, owner: params.owner ?? null };
  const search = params.q ?? null;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("adminSupport.list");
  const [labels, owners, wait] = await Promise.all([
    getSupportLabels(),
    listSupportOwners(),
    getWaitLabels(locale),
  ]);
  const format = getAppFormatter({ locale });
  const now = new Date();
  const today = agencyToday();
  const board = params.view === "board";
  const ownerName = (id: string | null) =>
    id ? (owners.find((owner) => owner.id === id)?.name ?? "—") : t("unassigned");

  // Every link keeps the other filters; changing a filter starts again from page one.
  const href = (change: Partial<SupportParams>) => ({
    pathname: "/admin/support" as const,
    query: supportQuery({ ...params, cursor: undefined, back: undefined, ...change }),
  });
  const rowHref = (row: SupportCardRow): Href => ({
    pathname: "/admin/support/[id]",
    params: { id: row.id },
    query: supportQuery(params),
  });
  const callee = (row: SupportCardRow): Callee => ({
    name: row.organizerName,
    phone:
      row.contactMethod === "phone"
        ? { href: row.contactValue, label: formatPhoneForDisplay(row.contactValue) }
        : null,
    email: row.contactMethod === "email" ? row.contactValue : null,
  });
  const badge = (row: SupportCardRow) => (
    <StatusBadge status={SUPPORT_BADGE[row.status]} label={labels.statuses[row.status]} />
  );
  const eventTitle = (row: SupportCardRow) =>
    row.eventTitle ? (
      <>
        <bdi>{row.eventTitle}</bdi> ·{" "}
      </>
    ) : null;
  /** What the request waits for: a first call, or a follow-up; else the day it came. */
  const progress = (row: SupportCardRow) => {
    if (row.status === "new") {
      const late = isCallLate(row, now);
      return (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {late ? <Badge variant="warning">{wait.late}</Badge> : null}
          <span className={cn(late && "font-semibold")}>{wait.waiting(row.createdAt, now)}</span>
        </span>
      );
    }
    return (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {isFollowUpDue(row, today) ? <Badge variant="warning">{t("followUpDue")}</Badge> : null}
        <span>
          {row.followUpOn && isOpenStatus(row.status)
            ? t("followUpOn", { date: wait.day(row.followUpOn) })
            : t("receivedOn", { date: format.dateTime(row.createdAt, "eventCardDate") })}
        </span>
      </span>
    );
  };
  const prefers = (row: SupportCardRow) =>
    row.preferredTime && isOpenStatus(row.status) ? (
      <span className="line-clamp-1 text-xs text-muted-foreground">
        <bdi>{t("prefers", { time: row.preferredTime })}</bdi>
      </span>
    ) : null;

  const kindGroup: DataTableFilterGroup = {
    label: t("byKind"),
    links: [
      { label: t("allKinds"), href: href({ kind: undefined }), current: !params.kind },
      ...SUPPORT_KINDS.map((kind) => ({
        label: labels.kinds[kind],
        href: href({ kind }),
        current: params.kind === kind,
      })),
    ],
  };
  const [viewer, ...colleagues] = owners;
  const ownerGroup: DataTableFilterGroup = {
    label: t("byOwner"),
    links: [
      { label: t("allOwners"), href: href({ owner: undefined }), current: !params.owner },
      ...(viewer
        ? [
            {
              label: t("mine"),
              href: href({ owner: viewer.id }),
              current: params.owner === viewer.id,
            },
          ]
        : []),
      { label: t("unassigned"), href: href({ owner: "none" }), current: params.owner === "none" },
      ...colleagues.map((owner) => ({
        label: owner.name,
        href: href({ owner: owner.id }),
        current: params.owner === owner.id,
      })),
    ],
  };
  // The board needs the width of a computer: on a phone it would be the list again.
  const views = (
    <nav aria-label={t("view")} className="hidden rounded-full bg-card p-1 lg:flex">
      {(["list", "board"] as const).map((view) => (
        <Link
          key={view}
          href={href({ view })}
          aria-current={params.view === view ? "page" : undefined}
          className="flex h-8 items-center rounded-full px-3.5 text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-muted aria-[current=page]:font-bold"
        >
          {view === "list" ? t("viewList") : t("viewBoard")}
        </Link>
      ))}
    </nav>
  );
  const header = (
    <div className="flex flex-col gap-1">
      <PageHeader title={t("title")} action={views} />
      <p className="max-w-3xl text-sm text-muted-foreground">{t("intro")}</p>
    </div>
  );

  if (board) {
    const columns = await listSupportBoard(filters, locale);
    const column = ({ status, total, rows }: (typeof columns)[number]) => (
      <section
        key={status}
        aria-labelledby={`column-${status}`}
        className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted p-3"
        data-testid={`board-${status}`}
      >
        <h2 id={`column-${status}`} className="text-sm font-bold">
          <Link
            href={href({ view: "list", status: status })}
            className="inline-flex min-h-8 items-center gap-2 rounded-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {labels.statuses[status]}
            <span className="text-muted-foreground tabular-nums">· {format.number(total)}</span>
          </Link>
        </h2>
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("columnEmpty")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((row) => (
              <li key={row.id}>
                {/* `relative`: the card's link covers the card, not the page. */}
                <Card className="relative flex-row items-start justify-between gap-2 p-3">
                  <span className="flex min-w-0 flex-col gap-1">
                    <Link href={rowHref(row)} className={cn("font-bold break-words", ROW_LINK)}>
                      <bdi>{row.organizerName}</bdi>
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {eventTitle(row)}
                      {labels.kinds[row.kind]} ·{" "}
                      <bdi className="inline-block">{ownerName(row.assigneeId)}</bdi>
                    </span>
                    <span className="text-xs">{progress(row)}</span>
                    {prefers(row)}
                  </span>
                  {isOpenStatus(row.status) ? <CallButton callee={callee(row)} /> : null}
                </Card>
              </li>
            ))}
          </ul>
        )}
        {total > rows.length ? (
          <Link
            href={href({ view: "list", status: status })}
            className="inline-flex min-h-11 items-center rounded-sm text-sm font-semibold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {t("more")}
          </Link>
        ) : null}
      </section>
    );
    const open = columns.filter(({ status }) => isOpenStatus(status));
    const finished = columns.filter(({ status }) => !isOpenStatus(status));
    const grid = "grid items-start gap-gutter md:grid-cols-3 lg:gap-4";
    return (
      <div className="flex flex-col gap-gutter lg:gap-4">
        {header}
        <Card className="gap-3 p-3 lg:flex-row lg:flex-wrap lg:gap-x-6 lg:bg-transparent lg:p-0">
          <div className="lg:hidden">
            <Link
              href={href({ view: "list" })}
              className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
            >
              {t("viewList")}
            </Link>
          </div>
          <LinkPills {...kindGroup} onPage showLabel />
          <LinkPills {...ownerGroup} onPage showLabel />
        </Card>
        <div className={grid}>{open.map(column)}</div>
        <details className="group/finished">
          <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-sm text-sm font-bold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            <ChevronDownIcon
              aria-hidden
              className="size-4.5 transition-transform group-open/finished:rotate-180"
            />
            {t("finished", { count: finished.reduce((sum, { total }) => sum + total, 0) })}
          </summary>
          <div className={cn(grid, "pt-2")}>{finished.map(column)}</div>
        </details>
      </div>
    );
  }

  const sort = params.sort ?? defaultSort(params.status);
  const [page, counts] = await Promise.all([
    listSupportRequests(
      { ...filters, search, status: params.status, sort },
      { cursor: parseKeysetCursor(params.cursor), back: params.back === "1" },
      locale,
    ),
    countSupportRequests({ ...filters, search }),
  ]);
  const columns: DataTableColumn<SupportCardRow>[] = [
    {
      key: "request",
      header: t("columns.request"),
      className: "align-top whitespace-normal",
      cell: (row) => (
        <span className="flex max-w-80 flex-col gap-1">
          <Link
            href={rowHref(row)}
            className={cn("font-bold underline-offset-4 hover:underline", ROW_LINK)}
          >
            <bdi>{row.organizerName}</bdi>
          </Link>
          <span className="text-xs text-muted-foreground">
            {eventTitle(row)}
            {labels.kinds[row.kind]}
          </span>
        </span>
      ),
    },
    {
      key: "phone",
      header: t("columns.phone"),
      className: "align-top whitespace-normal",
      cell: (row) => (
        <span className="flex flex-col">
          <CallCell callee={callee(row)} />
          {prefers(row)}
        </span>
      ),
    },
    {
      key: "owner",
      header: t("columns.owner"),
      className: "align-top whitespace-normal",
      cell: (row) => (
        <span className="block max-w-32 truncate" title={ownerName(row.assigneeId)}>
          <bdi>{ownerName(row.assigneeId)}</bdi>
        </span>
      ),
    },
    {
      key: "followUp",
      header: t("columns.followUp"),
      className: "align-top whitespace-normal",
      cell: (row) => (
        <span className="flex flex-col items-start gap-1">
          {badge(row)}
          {progress(row)}
        </span>
      ),
    },
  ];
  const tabs: Record<SupportTab, string> = {
    todo: t("tabs.todo"),
    new: t("tabs.new"),
    due: t("tabs.due"),
    finished: t("tabs.finished"),
    all: t("tabs.all"),
  };
  const sorts: Record<SupportSort, string> = {
    priority: t("sorts.priority"),
    newest: t("sorts.newest"),
    oldest: t("sorts.oldest"),
  };
  // A single stage, opened from the board, gets its own tab while it is shown.
  const stage = (SUPPORT_TABS as readonly string[]).includes(params.status)
    ? null
    : (params.status as Exclude<SupportStatus, "new">);
  const pressing = [
    counts.late ? t("summary.late", { count: counts.late }) : null,
    counts.due ? t("summary.due", { count: counts.due }) : null,
  ].filter((part): part is string => part !== null);
  const narrowed = Boolean(params.kind || params.owner || search);
  const openView = !stage && params.status !== "finished" && params.status !== "all";
  let summary: ReactNode = null;
  if (params.status === "todo" && (counts.todo > 0 || narrowed))
    summary = t("summary.todo", { count: counts.todo });
  else if (!stage && params.status !== "todo")
    summary = t("summary.requests", { count: counts[params.status as SupportTab] });

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      {header}
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={rowHref}
        mobile={{
          title: (row) => <bdi>{row.organizerName}</bdi>,
          subtitle: (row) => (
            <span className="flex flex-col gap-1 pt-0.5">
              <span>
                {eventTitle(row)}
                {labels.kinds[row.kind]} ·{" "}
                <bdi className="inline-block">{ownerName(row.assigneeId)}</bdi>
              </span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {badge(row)}
                {progress(row)}
              </span>
              {prefers(row)}
            </span>
          ),
          action: (row) => (isOpenStatus(row.status) ? <CallButton callee={callee(row)} /> : null),
        }}
        filters={{
          label: t("byStatus"),
          links: [
            ...SUPPORT_TABS.map((tab) => ({
              label: tabs[tab],
              href: href({ status: tab, sort: undefined }),
              current: params.status === tab,
              count: format.number(counts[tab]),
              waiting: (tab === "new" || tab === "due") && counts[tab] > 0,
            })),
            ...(stage
              ? [
                  {
                    label: labels.statuses[stage],
                    href: href({ status: stage }),
                    current: true,
                  },
                ]
              : []),
          ],
        }}
        moreFilters={[kindGroup, ownerGroup]}
        foldFilters
        search={{
          action: getPathname({ href: "/admin/support", locale }),
          keep: supportQuery({ ...params, q: undefined, cursor: undefined }),
          defaultValue: search ?? "",
          label: t("search"),
          placeholder: t("searchPlaceholder"),
          submitLabel: t("searchButton"),
        }}
        sort={{
          label: t("sort"),
          value: sort,
          options: SUPPORT_SORTS.filter((value) => openView || value !== "priority").map(
            (value) => ({ value, label: sorts[value], href: href({ sort: value }) }),
          ),
        }}
        summary={
          summary || (openView && pressing.length > 0) ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {summary}
              {openView && pressing.length > 0 ? (
                <span className="font-bold text-warning">{pressing.join(" · ")}</span>
              ) : null}
            </span>
          ) : null
        }
        empty={narrowed || !openView ? t("empty.filtered") : t("empty.todo")}
        emptyAction={
          narrowed
            ? {
                href: href({ kind: undefined, owner: undefined, q: undefined }),
                label: t("empty.clear"),
              }
            : openView
              ? { href: href({ status: "all" }), label: t("empty.seeAll") }
              : null
        }
        pagination={{
          firstHref: page.previous ? href({}) : null,
          previous: page.previous
            ? {
                href: href({ cursor: encodeKeysetCursor(page.previous), back: "1" }),
                label: t("previous"),
              }
            : null,
          nextHref: page.next ? href({ cursor: encodeKeysetCursor(page.next) }) : null,
          firstLabel: t("first"),
          nextLabel: t("next"),
        }}
      />
    </div>
  );
}
