import { cn } from "@/lib/utils";
import { TZDate } from "@date-fns/tz";
import { format as formatDate } from "date-fns";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import {
  DataTable,
  LinkPills,
  type DataTableColumn,
  ROW_LINK,
} from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getSupportLabels, SUPPORT_BADGE } from "@/features/support/components/support-labels";
import { isFollowUpDue, SUPPORT_KINDS, SUPPORT_STATUSES } from "@/features/support/lib/status";
import {
  listSupportBoard,
  listSupportOwners,
  listSupportRequests,
  type SupportFilters,
  type SupportListRow,
} from "@/features/support/queries";
import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link, type Href } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminSupport.list");
  return { title: t("title") };
}

const paramsSchema = z.object({
  view: z.enum(["list", "board"]).catch("list"),
  kind: z.enum(SUPPORT_KINDS).optional().catch(undefined),
  status: z.enum(SUPPORT_STATUSES).optional().catch(undefined),
  owner: z
    .union([z.uuid(), z.literal("none")])
    .optional()
    .catch(undefined),
  cursor: z.string().max(200).optional().catch(undefined),
});
type Params = z.infer<typeof paramsSchema>;

/** The support pipeline: a list (filters, pages) or a board by status. */
export default async function AdminSupportPage({
  searchParams,
}: PageProps<"/[locale]/admin/support">) {
  const params = paramsSchema.parse(await searchParams);
  const filters: SupportFilters = {
    kind: params.kind ?? null,
    status: params.status ?? null,
    owner: params.owner ?? null,
  };
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("adminSupport.list");
  const labels = await getSupportLabels();
  const owners = await listSupportOwners();
  const format = getAppFormatter({ locale });
  const today = formatDate(new TZDate(new Date(), DEFAULT_TIME_ZONE), "yyyy-MM-dd");
  const ownerName = (id: string | null) =>
    id ? (owners.find((owner) => owner.id === id)?.name ?? "—") : t("unassigned");

  // Every link keeps the other filters; changing a filter starts again from page one.
  const href = (change: Partial<Params>) => {
    const next = { ...params, cursor: undefined, ...change };
    const query = Object.fromEntries(
      Object.entries(next).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
    return { pathname: "/admin/support" as const, query };
  };
  const rowHref = (row: SupportListRow): Href => ({
    pathname: "/admin/support/[id]",
    params: { id: row.id },
  });
  const badge = (row: SupportListRow) => (
    <StatusBadge status={SUPPORT_BADGE[row.status]} label={labels.statuses[row.status]} />
  );
  const due = (row: SupportListRow) =>
    isFollowUpDue(row, today) ? <Badge variant="warning">{t("followUpDue")}</Badge> : null;
  const title = (row: SupportListRow) => (
    <span className="flex flex-col gap-0.5">
      <Link
        href={rowHref(row)}
        className={cn("font-bold underline-offset-4 hover:underline", ROW_LINK)}
        dir="auto"
      >
        {row.organizerName}
      </Link>
      <span className="text-xs text-muted-foreground">
        {row.eventTitle ? <bdi>{row.eventTitle}</bdi> : null}
        {row.eventTitle ? " · " : null}
        {format.dateTime(row.createdAt, "eventCardDate")}
      </span>
    </span>
  );

  const views = (
    <LinkPills
      onPage
      label={t("view")}
      links={[
        { label: t("viewList"), href: href({ view: "list" }), current: params.view === "list" },
        { label: t("viewBoard"), href: href({ view: "board" }), current: params.view === "board" },
      ]}
    />
  );
  const kindPills = (
    <LinkPills
      onPage
      label={t("byKind")}
      links={[
        { label: t("all"), href: href({ kind: undefined }), current: !params.kind },
        ...SUPPORT_KINDS.map((kind) => ({
          label: labels.kinds[kind],
          href: href({ kind }),
          current: params.kind === kind,
        })),
      ]}
    />
  );
  const ownerPills = (
    <LinkPills
      onPage
      label={t("byOwner")}
      links={[
        { label: t("all"), href: href({ owner: undefined }), current: !params.owner },
        { label: t("unassigned"), href: href({ owner: "none" }), current: params.owner === "none" },
        ...owners.map((owner) => ({
          label: owner.name,
          href: href({ owner: owner.id }),
          current: params.owner === owner.id,
        })),
      ]}
    />
  );

  const header = (
    <div className="flex flex-col gap-1">
      <PageHeader title={t("title")} />
      <p className="text-sm text-muted-foreground">{t("intro")}</p>
    </div>
  );

  if (params.view === "board") {
    const board = await listSupportBoard({ kind: filters.kind, owner: filters.owner }, locale);
    return (
      <div className="flex flex-col gap-gutter lg:gap-4">
        {header}
        <Card className="gap-3 p-3 lg:bg-transparent lg:p-0">
          {views}
          {kindPills}
          {ownerPills}
        </Card>
        <div className="grid gap-gutter md:grid-cols-2 xl:grid-cols-3">
          {board.map((column) => (
            <section
              key={column.status}
              aria-labelledby={`column-${column.status}`}
              className="flex flex-col gap-2 rounded-lg bg-muted p-3"
              data-testid={`board-${column.status}`}
            >
              <h2
                id={`column-${column.status}`}
                className="flex items-center gap-2 text-sm font-bold"
              >
                {labels.statuses[column.status]}
                <span className="text-muted-foreground tabular-nums">
                  · {column.rows.length}
                  {column.more ? "+" : ""}
                </span>
              </h2>
              {column.rows.length === 0 ? (
                <p className="text-xs text-muted-foreground">{t("columnEmpty")}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {column.rows.map((row) => (
                    <li key={row.id}>
                      <Card className="gap-1.5 p-3">
                        {title(row)}
                        <span className="flex flex-wrap items-center gap-2 text-xs">
                          <span>{labels.kinds[row.kind]}</span>
                          <span className="text-muted-foreground">
                            · {ownerName(row.assigneeId)}
                          </span>
                          {due(row)}
                        </span>
                      </Card>
                    </li>
                  ))}
                </ul>
              )}
              {column.more ? <p className="text-xs text-muted-foreground">{t("more")}</p> : null}
            </section>
          ))}
        </div>
      </div>
    );
  }

  const cursor = parseKeysetCursor(params.cursor);
  const page = await listSupportRequests(filters, cursor, locale);
  const columns: DataTableColumn<SupportListRow>[] = [
    { key: "request", header: t("columns.request"), cell: title },
    { key: "kind", header: t("columns.kind"), cell: (row) => labels.kinds[row.kind] },
    { key: "status", header: t("columns.status"), cell: badge },
    {
      key: "owner",
      header: t("columns.owner"),
      cell: (row) => (
        <span dir="auto" className="block max-w-48 truncate">
          {ownerName(row.assigneeId)}
        </span>
      ),
    },
    {
      key: "followUp",
      header: t("columns.followUp"),
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          {row.followUpOn
            ? getAppFormatter({ locale, timeZone: "UTC" }).dateTime(
                new Date(`${row.followUpOn}T12:00:00Z`),
                "eventCardDate",
              )
            : "—"}
          {due(row)}
        </span>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      {header}
      <Card className="gap-3 p-3 lg:bg-transparent lg:p-0">
        {views}
        {kindPills}
        {ownerPills}
      </Card>
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={rowHref}
        mobile={{
          title: (row) => <span dir="auto">{row.organizerName}</span>,
          subtitle: (row) => (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {badge(row)}
              <span dir="auto">
                {[labels.kinds[row.kind], ownerName(row.assigneeId)].join(" · ")}
              </span>
              {due(row)}
            </span>
          ),
        }}
        filters={{
          label: t("byStatus"),
          links: [
            { label: t("all"), href: href({ status: undefined }), current: !params.status },
            ...SUPPORT_STATUSES.map((status) => ({
              label: labels.statuses[status],
              href: href({ status }),
              current: params.status === status,
            })),
          ],
        }}
        empty={t("empty")}
        pagination={{
          firstHref: cursor ? href({}) : null,
          nextHref: page.next ? href({ cursor: encodeKeysetCursor(page.next) }) : null,
          firstLabel: t("first"),
          nextLabel: t("next"),
        }}
      />
    </div>
  );
}
