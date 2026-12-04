import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";

import { DataTable, LinkPills, type DataTableColumn } from "@/components/admin/data-table";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { listDataRequests, type DataRequestRow } from "@/features/privacy/admin-queries";
import { NewDataRequestForm } from "@/features/privacy/components/admin-privacy-forms";
import {
  DATA_REQUEST_BADGE,
  getDataRequestLabels,
} from "@/features/privacy/components/privacy-labels";
import {
  DATA_REQUEST_KINDS,
  DATA_REQUEST_STATUSES,
  dueState,
} from "@/features/privacy/lib/requests";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link, type Href } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminPrivacy.list");
  return { title: t("title") };
}

const paramsSchema = z.object({
  kind: z.enum(DATA_REQUEST_KINDS).optional().catch(undefined),
  status: z.enum(DATA_REQUEST_STATUSES).optional().catch(undefined),
  cursor: z.string().max(200).optional().catch(undefined),
});
type Params = z.infer<typeof paramsSchema>;

/** Personal-data requests by due date (late ones first), with kind and status filters. */
export default async function AdminDataRequestsPage({
  searchParams,
}: PageProps<"/[locale]/admin/data-requests">) {
  const params = paramsSchema.parse(await searchParams);
  const cursor = parseKeysetCursor(params.cursor);
  const page = await listDataRequests(
    { kind: params.kind ?? null, status: params.status ?? "active" },
    cursor,
  );
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("adminPrivacy.list");
  const labels = await getDataRequestLabels();
  const format = getAppFormatter({ locale });
  const now = new Date();

  const href = (change: Partial<Params>) => {
    const next = { ...params, cursor: undefined, ...change };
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
  const who = (row: DataRequestRow) => row.email ?? t("erased");
  const due = (row: DataRequestRow) => {
    const state = dueState(row, now);
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span>{format.dateTime(row.dueAt, "eventCardDate")}</span>
        {state === "overdue" ? <Badge variant="destructive">{t("overdue")}</Badge> : null}
        {state === "due_soon" ? <Badge variant="warning">{t("dueSoon")}</Badge> : null}
        {row.manualReview ? <Badge variant="muted">{t("manual")}</Badge> : null}
      </span>
    );
  };
  const badge = (row: DataRequestRow) => (
    <StatusBadge status={DATA_REQUEST_BADGE[row.status]} label={labels.statuses[row.status]} />
  );
  const columns: DataTableColumn<DataRequestRow>[] = [
    {
      key: "person",
      header: t("columns.person"),
      cell: (row) => (
        <Link
          href={rowHref(row)}
          className="block max-w-64 truncate font-bold underline-offset-4 hover:underline"
          dir="ltr"
        >
          {who(row)}
        </Link>
      ),
    },
    { key: "kind", header: t("columns.kind"), cell: (row) => labels.kinds[row.kind] },
    { key: "status", header: t("columns.status"), cell: badge },
    { key: "due", header: t("columns.due"), cell: due },
  ];

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <Card className="gap-3 p-3 lg:p-4">
        <h2 className="text-body font-bold">{t("record")}</h2>
        <FormMessagesProvider>
          <NewDataRequestForm
            kinds={DATA_REQUEST_KINDS.map((kind) => ({ value: kind, label: labels.kinds[kind] }))}
            channels={[
              { value: "email", label: t("channels.email") },
              { value: "phone", label: t("channels.phone") },
            ]}
            labels={{
              email: t("form.email"),
              kind: t("form.kind"),
              channel: t("form.channel"),
              details: t("form.details"),
              detailsHint: t("form.detailsHint"),
              submit: t("form.submit"),
            }}
          />
        </FormMessagesProvider>
      </Card>
      <Card className="gap-3 p-3 lg:bg-transparent lg:p-0">
        <LinkPills
          onPage
          label={t("byKind")}
          links={[
            { label: t("all"), href: href({ kind: undefined }), current: !params.kind },
            ...DATA_REQUEST_KINDS.map((kind) => ({
              label: labels.kinds[kind],
              href: href({ kind }),
              current: params.kind === kind,
            })),
          ]}
        />
      </Card>
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={rowHref}
        mobile={{
          title: (row) => <span dir="ltr">{who(row)}</span>,
          subtitle: (row) => (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {badge(row)}
              <span>{labels.kinds[row.kind]}</span>
              {due(row)}
            </span>
          ),
        }}
        filters={{
          label: t("byStatus"),
          links: [
            { label: t("active"), href: href({ status: undefined }), current: !params.status },
            ...DATA_REQUEST_STATUSES.map((status) => ({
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
