import { DownloadIcon, PencilIcon, Trash2Icon } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import {
  DataTable,
  ROW_LINK,
  type DataTableColumn,
  type DataTableFilterGroup,
} from "@/components/admin/data-table";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import {
  countDataRequests,
  listDataRequests,
  type DataRequestRow,
} from "@/features/privacy/admin-queries";
import { NewDataRequestSheet } from "@/features/privacy/components/admin-privacy-forms";
import {
  DATA_REQUEST_BADGE,
  getDataRequestLabels,
} from "@/features/privacy/components/privacy-labels";
import {
  DATA_REQUEST_KINDS,
  DATA_REQUEST_STATUSES,
  dueState,
} from "@/features/privacy/lib/requests";
import { PRIVACY, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link, type Href } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminPrivacy.list");
  return { title: t("title") };
}

const paramsSchema = z.object({
  kind: z.enum(DATA_REQUEST_KINDS).optional().catch(undefined),
  status: z.enum(DATA_REQUEST_STATUSES).optional().catch(undefined),
  q: z.string().trim().min(1).max(254).optional().catch(undefined),
  cursor: z.string().max(200).optional().catch(undefined),
  back: z.literal("1").optional().catch(undefined),
});
type Params = z.infer<typeof paramsSchema>;

const DAY = 24 * 60 * 60 * 1000;

/**
 * Personal-data requests by time left (late ones first), with the late and due-soon
 * counts on top; closed requests read most recently closed first.
 */
export default async function AdminDataRequestsPage({
  searchParams,
}: PageProps<"/[locale]/admin/data-requests">) {
  const params = paramsSchema.parse(await searchParams);
  const cursor = parseKeysetCursor(params.cursor);
  const status = params.status ?? "active";
  const t = await getTranslations("adminPrivacy.list");
  const [page, counts, locale, labels] = await Promise.all([
    listDataRequests(
      { kind: params.kind ?? null, status, search: params.q ?? null },
      cursor,
      params.back === "1",
    ),
    countDataRequests(),
    getLocale() as Promise<Locale>,
    getDataRequestLabels(),
  ]);
  const format = getAppFormatter({ locale });
  const n = (value: number) => format.number(value);
  const now = new Date();
  const closedView = status === "closed";

  const href = (change: Partial<Params>) => {
    const next = { ...params, cursor: undefined, back: undefined, ...change };
    const query = Object.fromEntries(
      Object.entries(next).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
    return { pathname: "/admin/data-requests" as const, query };
  };
  const rowHref = (row: DataRequestRow): Href => ({
    pathname: "/admin/data-requests/[id]",
    params: { id: row.id },
  });
  // An erased account has no address left: the request's own reference tells them apart.
  const who = (row: DataRequestRow) =>
    row.email ? (
      <bdi dir="ltr">{row.email}</bdi>
    ) : (
      t("erasedRef", { ref: row.id.slice(-8).toUpperCase() })
    );
  // Deleting an account cannot be undone, so it never looks like a download.
  const kindIcons = { access: DownloadIcon, rectification: PencilIcon, deletion: Trash2Icon };
  const kind = (row: DataRequestRow) => {
    const Icon = kindIcons[row.kind];
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5",
          row.kind === "deletion" && "font-bold text-destructive",
        )}
      >
        <Icon aria-hidden className="size-4 shrink-0" />
        {labels.kinds[row.kind]}
      </span>
    );
  };
  const channels: Record<DataRequestRow["channel"], string> = {
    account: t("channels.account"),
    email: t("channels.email"),
    phone: t("channels.phone"),
  };
  const received = (row: DataRequestRow) =>
    t("received", {
      channel: channels[row.channel],
      date: format.dateTime(row.createdAt, "eventCardDate"),
    });

  /** Time left first, in words and in colour; the date itself is the quiet second line. */
  const due = (row: DataRequestRow) => {
    if (row.closedAt) {
      const late = row.closedAt.getTime() > row.dueAt.getTime();
      return (
        <span className="flex flex-col items-start gap-1">
          <span>{t("closedOn", { date: format.dateTime(row.closedAt, "eventCardDate") })}</span>
          <Badge variant={late ? "warning" : "muted"}>{late ? t("closedLate") : t("onTime")}</Badge>
        </span>
      );
    }
    const state = dueState(row, now);
    const remaining = row.dueAt.getTime() - now.getTime();
    const left =
      state === "overdue"
        ? t("lateBy", { count: Math.max(1, Math.floor(-remaining / DAY)) })
        : remaining < DAY
          ? t("dueToday")
          : t("dueIn", { count: Math.floor(remaining / DAY) });
    return (
      <span className="flex flex-col items-start gap-0.5">
        <span
          className={cn(
            "font-bold",
            state === "overdue" && "text-destructive",
            state === "due_soon" && "text-warning",
          )}
        >
          {left}
        </span>
        <span className="text-xs text-muted-foreground">
          {t("dueOn", { date: format.dateTime(row.dueAt, "eventCardDate") })}
        </span>
      </span>
    );
  };
  const badges = (row: DataRequestRow) => (
    <span className="flex flex-wrap items-center gap-2">
      <StatusBadge status={DATA_REQUEST_BADGE[row.status]} label={labels.statuses[row.status]} />
      {row.manualReview && row.status !== "closed" ? (
        <Badge variant="warning">{t("manual")}</Badge>
      ) : null}
    </span>
  );
  const columns: DataTableColumn<DataRequestRow>[] = [
    {
      key: "person",
      header: t("columns.person"),
      cell: (row) => (
        <span className="flex max-w-72 flex-col gap-0.5">
          <Link
            href={rowHref(row)}
            className={cn("truncate font-bold underline-offset-4 hover:underline", ROW_LINK)}
          >
            {who(row)}
          </Link>
          <span className="text-xs text-muted-foreground">{received(row)}</span>
        </span>
      ),
    },
    { key: "kind", header: t("columns.kind"), cell: kind },
    { key: "status", header: t("columns.status"), cell: badges },
    { key: "due", header: closedView ? t("columns.closed") : t("columns.due"), cell: due },
  ];

  const statusGroup: DataTableFilterGroup = {
    label: t("byStatus"),
    links: [
      {
        label: t("active"),
        href: href({ status: undefined }),
        current: !params.status,
        count: n(counts.active),
      },
      ...DATA_REQUEST_STATUSES.map((value) => ({
        label: labels.statuses[value],
        href: href({ status: value }),
        current: params.status === value,
        count: n(
          value === "open"
            ? counts.open
            : value === "in_progress"
              ? counts.inProgress
              : counts.closed,
        ),
      })),
    ],
  };
  // Kind counts are the requests still to handle; on the closed view they would mislead.
  const kindGroup: DataTableFilterGroup = {
    label: t("byKind"),
    links: [
      { label: t("all"), href: href({ kind: undefined }), current: !params.kind },
      ...DATA_REQUEST_KINDS.map((kind) => ({
        label: labels.kinds[kind],
        href: href({ kind }),
        current: params.kind === kind,
        ...(closedView ? {} : { count: n(counts.kinds[kind]) }),
      })),
    ],
  };

  const urgent = [
    counts.overdue ? t("summary.overdue", { count: counts.overdue }) : null,
    counts.dueSoon
      ? t("summary.dueSoon", { count: counts.dueSoon, days: PRIVACY.dueSoonDays })
      : null,
    counts.manual ? t("summary.manual", { count: counts.manual }) : null,
  ].filter((part): part is string => part !== null);
  const summary = params.q ? (
    t("summary.search", { query: params.q })
  ) : closedView ? (
    t("summary.closed", { count: counts.closed })
  ) : counts.active === 0 ? (
    t("summary.clear")
  ) : (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>{t("summary.active", { count: counts.active })}</span>
      {urgent.length ? (
        <span className="font-bold text-destructive">{urgent.join(" · ")}</span>
      ) : (
        <span>{t("summary.noneUrgent")}</span>
      )}
    </span>
  );
  const narrowed = Boolean(params.q || params.kind || params.status);
  const empty = params.q
    ? t("emptySearch", { query: params.q })
    : narrowed
      ? t("emptyFiltered")
      : t("emptyActive");

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader
          title={t("title")}
          className="flex-wrap"
          action={
            <FormMessagesProvider>
              <NewDataRequestSheet
                sheet={{
                  open: t("recordButton"),
                  title: t("recordTitle"),
                  description: t("record"),
                  close: t("close"),
                }}
                kinds={DATA_REQUEST_KINDS.map((kind) => ({
                  value: kind,
                  label: labels.kinds[kind],
                }))}
                channels={[
                  { value: "email", label: t("channels.email") },
                  { value: "phone", label: t("channels.phone") },
                ]}
                labels={{
                  email: t("form.email"),
                  kind: t("form.kind"),
                  channel: t("form.channel"),
                  kindPlaceholder: t("form.kindPlaceholder"),
                  channelPlaceholder: t("form.channelPlaceholder"),
                  clock: t("form.clock"),
                  another: t("form.another"),
                  details: t("form.details"),
                  detailsHint: t("form.detailsHint"),
                  submit: t("form.submit"),
                }}
              />
            </FormMessagesProvider>
          }
        />
        <p className="max-w-3xl text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <h2 className="font-display text-h3">
        {closedView ? t("closedHeading") : t("queueHeading")}
      </h2>
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={rowHref}
        mobile={{
          title: who,
          // Two fixed lines: what it is, then how long is left, always at the same end.
          subtitle: (row) => (
            <span className="flex flex-col gap-1.5 pt-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                {kind(row)}
                {badges(row)}
              </span>
              <span className="flex items-end justify-between gap-3">
                <span className="min-w-0">{received(row)}</span>
                <span className="shrink-0 text-end text-sm [&>span]:items-end">{due(row)}</span>
              </span>
            </span>
          ),
        }}
        filters={statusGroup}
        moreFilters={[kindGroup]}
        summary={summary}
        search={{
          action: getPathname({ href: "/admin/data-requests", locale }),
          keep: {
            ...(params.status ? { status: params.status } : {}),
            ...(params.kind ? { kind: params.kind } : {}),
          },
          defaultValue: params.q ?? "",
          label: t("search"),
          placeholder: t("searchPlaceholder"),
          submitLabel: t("searchButton"),
        }}
        empty={empty}
        emptyAction={
          narrowed
            ? {
                href: href({ q: undefined, kind: undefined, status: undefined }),
                label: t("clearFilters"),
              }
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
