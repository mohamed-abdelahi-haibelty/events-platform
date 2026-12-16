import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { CallButton, CallCell, type Callee } from "@/components/admin/call-links";
import { DataTable, type DataTableColumn, ROW_LINK } from "@/components/admin/data-table";
import { getWaitLabels } from "@/components/admin/wait-labels";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { getAdminOptionLabels } from "@/features/options/components/admin-option-labels";
import { getOptionLabels, OPTION_BADGE } from "@/features/options/components/option-labels";
import { callState } from "@/features/options/lib/calls";
import {
  QUEUE_TABS,
  queueParamsSchema,
  queueQuery,
  type QueueParams,
  type QueueTab,
} from "@/features/options/lib/queue-link";
import { countOptionQueue, listOptionQueue, type OptionQueueRow } from "@/features/options/queries";
import { formatPhoneForDisplay } from "@/features/profile/lib/phone";
import { agencyToday } from "@/lib/agency-day";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link, type Href } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminOptions.list");
  return { title: t("title") };
}

/**
 * Paid option requests. "To call back" is a call list: one row per event, whoever has
 * waited longest first, with the number and the last call. Active and closed requests
 * show what was agreed, or how it ended.
 */
export default async function AdminOptionsPage({
  searchParams,
}: PageProps<"/[locale]/admin/options">) {
  const params = queueParamsSchema.parse(await searchParams);
  const { tab } = params;
  const locale = (await getLocale()) as Locale;
  const search = params.q ?? null;
  const t = await getTranslations("adminOptions.list");
  const [page, counts, labels, adminLabels, wait] = await Promise.all([
    listOptionQueue(
      { tab, search, cursor: parseKeysetCursor(params.cursor), back: params.back === "1" },
      locale,
    ),
    countOptionQueue(search),
    getOptionLabels(locale),
    getAdminOptionLabels(),
    getWaitLabels(locale),
  ]);
  const format = getAppFormatter({ locale });
  const now = new Date();
  const today = agencyToday();
  const day = (date: Date | null) => (date ? format.dateTime(date, "eventCardDate") : "—");

  const href = (change: Partial<QueueParams>) => ({
    pathname: "/admin/options" as const,
    query: queueQuery({ ...params, cursor: undefined, back: undefined, ...change }),
  });
  const rowHref = (row: OptionQueueRow): Href => ({
    pathname: "/admin/options/[id]",
    params: { id: row.id },
    query: queueQuery(params),
  });
  const callee = (row: OptionQueueRow): Callee => ({
    name: row.contactName ?? row.organizerName,
    phone: row.callbackPhone
      ? { href: row.callbackPhone, label: formatPhoneForDisplay(row.callbackPhone) }
      : null,
    email: row.requesterEmail,
  });

  /** Only what is unusual: everything in this tab is "to call back" already. */
  const exceptions = (row: OptionQueueRow) => {
    if (row.options.some(({ status }) => status === "paid"))
      return <Badge variant="success">{t("paid")}</Badge>;
    if (row.options.some(({ status }) => status === "quoted" || status === "accepted"))
      return <Badge variant="muted">{t("oldQuote")}</Badge>;
    return null;
  };
  const optionNames = (row: OptionQueueRow) => (
    <span className="flex flex-wrap gap-1">
      {row.options.map(({ id, option }) => (
        <Badge key={id} variant="muted">
          {labels.names[option]}
        </Badge>
      ))}
      {tab === "todo" ? exceptions(row) : null}
    </span>
  );
  /** How long they have waited, or what came of the last call and when to call again. */
  const waiting = (row: OptionQueueRow) => {
    const state = callState(
      { requestedAt: row.createdAt, lastCallAt: row.lastCallAt, followUpOn: row.followUpOn },
      now,
      today,
    );
    return (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {state === "late" ? <Badge variant="warning">{wait.late}</Badge> : null}
        {state === "due" ? <Badge variant="warning">{t("followUpDue")}</Badge> : null}
        {row.lastCallAt && row.lastCallOutcome ? (
          <span>
            {t("calledOn", {
              outcome: adminLabels.outcomes[row.lastCallOutcome],
              date: day(row.lastCallAt),
            })}
          </span>
        ) : (
          <span className={cn(state === "late" && "font-semibold")}>
            {wait.waiting(row.createdAt, now)}
          </span>
        )}
        {state === "planned" && row.followUpOn ? (
          <span className="text-muted-foreground">
            {t("followUpOn", { date: wait.day(row.followUpOn) })}
          </span>
        ) : null}
      </span>
    );
  };
  const note = (row: OptionQueueRow) =>
    row.requestNote ? (
      <span className="line-clamp-2 text-xs text-foreground">
        <bdi>{t("quote", { text: row.requestNote })}</bdi>
      </span>
    ) : null;
  const amount = (row: OptionQueueRow) =>
    row.amount !== null && row.currency ? (
      <bdi className="font-semibold">{labels.amount(row.amount, row.currency)}</bdi>
    ) : (
      <span className="text-muted-foreground">{t("noAmount")}</span>
    );
  const ending = (row: OptionQueueRow) => (
    <span className="flex flex-col items-start gap-1">
      {row.options.map(({ id, status }) => (
        <StatusBadge key={id} status={OPTION_BADGE[status]} label={labels.statuses[status]} />
      ))}
      {row.closingReason ? (
        <span className="line-clamp-2 text-xs">
          <bdi>{row.closingReason}</bdi>
        </span>
      ) : null}
    </span>
  );

  const eventColumn: DataTableColumn<OptionQueueRow> = {
    key: "event",
    header: t("columns.event"),
    className: "align-top whitespace-normal",
    cell: (row) => (
      <span className="flex max-w-80 flex-col gap-1">
        <Link
          href={rowHref(row)}
          className={cn("font-bold underline-offset-4 hover:underline", ROW_LINK)}
        >
          <bdi>{row.eventTitle}</bdi>
        </Link>
        <span className="text-xs text-muted-foreground">
          <bdi>{row.organizerName}</bdi> · {wait.event({ ...row, status: row.eventStatus }, now)}
        </span>
        {tab === "todo" ? note(row) : null}
      </span>
    ),
  };
  const optionColumn: DataTableColumn<OptionQueueRow> = {
    key: "option",
    header: t("columns.option"),
    className: "align-top whitespace-normal",
    cell: optionNames,
  };
  const columns: Record<QueueTab, DataTableColumn<OptionQueueRow>[]> = {
    todo: [
      eventColumn,
      {
        key: "phone",
        header: t("columns.phone"),
        className: "align-top whitespace-normal",
        cell: (row) => (
          <span className="flex flex-col">
            <bdi className="text-xs text-muted-foreground">
              {row.contactName ?? row.organizerName}
            </bdi>
            <CallCell callee={callee(row)} />
          </span>
        ),
      },
      {
        key: "waiting",
        header: t("columns.waiting"),
        className: "align-top whitespace-normal",
        cell: waiting,
      },
      optionColumn,
    ],
    active: [
      eventColumn,
      optionColumn,
      {
        key: "amount",
        header: t("columns.amount"),
        className: "align-top whitespace-normal",
        cell: amount,
      },
      {
        key: "activated",
        header: t("columns.activated"),
        className: "align-top whitespace-normal",
        cell: (row) => day(row.activatedAt),
      },
    ],
    closed: [
      eventColumn,
      optionColumn,
      {
        key: "outcome",
        header: t("columns.outcome"),
        className: "align-top whitespace-normal",
        cell: ending,
      },
      {
        key: "closed",
        header: t("columns.closed"),
        className: "align-top whitespace-normal",
        cell: (row) => day(row.closedAt),
      },
    ],
  };
  const phoneDetail: Record<QueueTab, (row: OptionQueueRow) => React.ReactNode> = {
    todo: (row) => (
      <>
        {waiting(row)}
        <span>
          <bdi>{row.contactName ?? row.organizerName}</bdi>
          {row.callbackPhone ? (
            <>
              {" · "}
              <bdi dir="ltr" className="font-semibold text-foreground tabular-nums">
                {formatPhoneForDisplay(row.callbackPhone)}
              </bdi>
            </>
          ) : null}
        </span>
        {note(row)}
      </>
    ),
    active: (row) => (
      <span>
        {amount(row)} · {day(row.activatedAt)}
      </span>
    ),
    closed: (row) => (
      <>
        {ending(row)}
        <span>{day(row.closedAt)}</span>
      </>
    ),
  };

  const tabs: Record<QueueTab, string> = {
    todo: t("tabs.todo"),
    active: t("tabs.active"),
    closed: t("tabs.closed"),
  };
  const intro: Record<QueueTab, string> = {
    todo: t("intro.todo"),
    active: t("intro.active"),
    closed: t("intro.closed"),
  };
  const empty: Record<QueueTab, string> = {
    todo: t("empty.todo"),
    active: t("empty.active"),
    closed: t("empty.closed"),
  };
  const total: Record<QueueTab, string> = {
    todo: t("summary.todo", { count: counts.todo }),
    active: t("summary.active", { count: counts.active }),
    closed: t("summary.closed", { count: counts.closed }),
  };
  const pressing = [
    counts.late ? t("summary.late", { count: counts.late }) : null,
    counts.due ? t("summary.due", { count: counts.due }) : null,
  ].filter((part): part is string => part !== null);
  const summary =
    counts[tab] === 0 && !search ? null : (
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {search ? <span>{t("summary.search", { query: search })}</span> : null}
        <span>{total[tab]}</span>
        {tab === "todo" && pressing.length > 0 ? (
          <span className="font-bold text-warning">{pressing.join(" · ")}</span>
        ) : null}
      </span>
    );

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="max-w-3xl text-sm text-muted-foreground">{intro[tab]}</p>
      </div>
      <DataTable
        caption={t("caption")}
        columns={columns[tab]}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={rowHref}
        mobile={{
          title: (row) => <bdi>{row.eventTitle}</bdi>,
          subtitle: (row) => (
            <span className="flex flex-col gap-1 pt-0.5">
              <span>{wait.event({ ...row, status: row.eventStatus }, now)}</span>
              {optionNames(row)}
              {phoneDetail[tab](row)}
            </span>
          ),
          ...(tab === "todo"
            ? { action: (row: OptionQueueRow) => <CallButton callee={callee(row)} /> }
            : {}),
        }}
        filters={{
          label: t("filters"),
          links: QUEUE_TABS.map((value) => ({
            label: tabs[value],
            href: href({ tab: value }),
            current: value === tab,
            count: format.number(counts[value]),
            waiting: value === "todo" && counts.todo > 0,
          })),
        }}
        search={{
          action: getPathname({ href: "/admin/options", locale }),
          keep: tab === "todo" ? {} : { tab },
          defaultValue: search ?? "",
          label: t("search"),
          placeholder: t("searchPlaceholder"),
          submitLabel: t("searchButton"),
        }}
        summary={summary}
        empty={search ? t("empty.search", { query: search }) : empty[tab]}
        emptyAction={
          search
            ? { href: href({ q: undefined }), label: t("empty.clear") }
            : tab === "todo"
              ? { href: href({ tab: "active" }), label: t("empty.seeActive") }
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
