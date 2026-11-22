import { DownloadIcon } from "lucide-react";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { DataTable, type DataTableColumn } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AuditFilterForm } from "@/features/audit/components/audit-filter-form";
import { getAuditWording } from "@/features/audit/components/describe";
import { AUDIT_FAMILY_KEYS } from "@/features/audit/lib/families";
import {
  AUDIT_ENTITY_TYPES,
  auditFilterQuery,
  parseAuditFilters,
} from "@/features/audit/lib/filters";
import { listAuditLog, type AuditEntry } from "@/features/audit/queries";
import { AUDIT, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link, type Href } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auditLog");
  return { title: t("title") };
}

/** The sensitive-action log: newest first, filtered by family, actor, item and dates. */
export default async function AdminAuditLogPage({
  searchParams,
}: PageProps<"/[locale]/admin/audit-log">) {
  const params = await searchParams;
  const filters = parseAuditFilters(params);
  const cursor = parseKeysetCursor(typeof params.cursor === "string" ? params.cursor : null);
  const locale = (await getLocale()) as Locale;
  const page = await listAuditLog(filters, cursor, locale);
  const t = await getTranslations("auditLog");
  const [wording, messages] = await Promise.all([getAuditWording(locale), getMessages()]);
  const format = getAppFormatter({ locale });
  const query = auditFilterQuery(filters);

  const href = (change: Record<string, string | undefined>) => {
    const next = { ...query, ...change };
    return {
      pathname: "/admin/audit-log" as const,
      query: Object.fromEntries(
        Object.entries(next).filter((entry): entry is [string, string] => Boolean(entry[1])),
      ),
    };
  };
  const rowHref = (row: AuditEntry): Href => ({
    pathname: "/admin/audit-log/[id]",
    params: { id: row.id },
  });
  const when = (row: AuditEntry) => (
    <time dateTime={row.createdAt.toISOString()} className="whitespace-nowrap tabular-nums">
      {format.dateTime(row.createdAt, "adminDateTime")}
    </time>
  );
  const item = (row: AuditEntry) => (
    <span className="flex flex-col">
      <span className="text-xs text-muted-foreground">{wording.entityType(row.entityType)}</span>
      {row.entityLabel ? <bdi className="wrap-anywhere">{row.entityLabel}</bdi> : null}
    </span>
  );
  const columns: DataTableColumn<AuditEntry>[] = [
    { key: "when", header: t("columns.when"), cell: when },
    {
      key: "action",
      header: t("columns.action"),
      cell: (row) => (
        <Link
          href={rowHref(row)}
          className="block max-w-96 font-bold wrap-anywhere underline-offset-4 hover:underline"
        >
          {wording.describe(row)}
        </Link>
      ),
    },
    { key: "actor", header: t("columns.actor"), cell: (row) => <bdi>{wording.actor(row)}</bdi> },
    { key: "entity", header: t("columns.entity"), cell: item },
  ];
  const exportQuery = new URLSearchParams({ ...query, locale }).toString();

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <Card className="gap-4 p-3 lg:p-4">
        <NextIntlClientProvider messages={{ auditLog: { filters: messages.auditLog.filters } }}>
          <AuditFilterForm
            key={exportQuery}
            query={query}
            entityTypes={AUDIT_ENTITY_TYPES.map((type) => ({
              value: type,
              label: wording.entityType(type),
            }))}
          />
        </NextIntlClientProvider>
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <a
            href={`/api/admin/audit-log/export?${exportQuery}`}
            className={buttonVariants({ variant: "secondary" })}
            download
          >
            <DownloadIcon aria-hidden />
            {t("export")}
          </a>
          <p className="text-xs text-muted-foreground">
            {t("exportHint", { max: AUDIT.exportMaxRows })}
          </p>
        </div>
      </Card>
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={rowHref}
        mobile={{
          title: (row) => wording.describe(row),
          subtitle: (row) => (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {when(row)}
              <bdi>{wording.actor(row)}</bdi>
              {row.entityLabel ? <bdi className="wrap-anywhere">{row.entityLabel}</bdi> : null}
            </span>
          ),
        }}
        filters={{
          label: t("familyLabel"),
          links: [
            {
              label: t("allFamilies"),
              href: href({ family: undefined }),
              current: !filters.family,
            },
            ...AUDIT_FAMILY_KEYS.map((family) => ({
              label: wording.families[family],
              href: href({ family }),
              current: filters.family === family,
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
