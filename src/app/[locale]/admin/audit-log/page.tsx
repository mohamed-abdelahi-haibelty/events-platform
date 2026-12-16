import { XIcon } from "lucide-react";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";

import { DataTable, ROW_LINK, type DataTableColumn } from "@/components/admin/data-table";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { AuditFilterForm } from "@/features/audit/components/audit-filter-form";
import { getAuditWording } from "@/features/audit/components/describe";
import { AUDIT_FAMILY_KEYS } from "@/features/audit/lib/families";
import {
  AUDIT_ENTITY_GROUPS,
  auditFilterQuery,
  auditPresets,
  ignoredAuditParams,
  parseAuditFilters,
} from "@/features/audit/lib/filters";
import { listAuditLog, type AuditEntry } from "@/features/audit/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link, type Href } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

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
  const ignored = ignoredAuditParams(params);
  const cursor = parseKeysetCursor(typeof params.cursor === "string" ? params.cursor : null);
  const locale = (await getLocale()) as Locale;
  const page = await listAuditLog(filters, cursor, locale, params.back === "1");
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
  const familyLabel = (family: string) =>
    family === "other"
      ? t("otherFamily")
      : wording.families[family as (typeof AUDIT_FAMILY_KEYS)[number]];
  const when = (row: AuditEntry) => (
    <time
      dateTime={row.createdAt.toISOString()}
      title={row.createdAt.toISOString()}
      className="whitespace-nowrap tabular-nums"
    >
      {format.dateTime(row.createdAt, "adminDateTime")}
    </time>
  );
  const pivot = "relative z-10 underline-offset-4 hover:underline";
  const actor = (row: AuditEntry) => (
    <span className="flex flex-col items-start gap-0.5">
      {row.actorId ? (
        <Link href={href({ actor: row.actorId, cursor: undefined })} className={pivot}>
          <bdi>{wording.actor(row)}</bdi>
        </Link>
      ) : (
        <bdi>{wording.actor(row)}</bdi>
      )}
      <span className="text-xs text-muted-foreground">{wording.role(row)}</span>
    </span>
  );
  const item = (row: AuditEntry) => (
    <span className="flex flex-col items-start">
      <span className="text-xs text-muted-foreground">{wording.entityType(row.entityType)}</span>
      <Link
        href={href({ entityType: row.entityType, entity: row.entityId, cursor: undefined })}
        className={cn(pivot, "wrap-anywhere")}
      >
        {row.entityLabel ? <bdi>{row.entityLabel}</bdi> : t("thisItem")}
      </Link>
    </span>
  );
  const reason = (row: AuditEntry) =>
    row.metadata.reason ? (
      <span
        className="line-clamp-2 text-xs font-normal whitespace-normal text-muted-foreground"
        dir="auto"
      >
        {t("reasonLine", { reason: row.metadata.reason })}
      </span>
    ) : null;
  const columns: DataTableColumn<AuditEntry>[] = [
    { key: "when", header: t("columns.whenZone"), cell: when },
    {
      key: "action",
      header: t("columns.action"),
      cell: (row) => (
        <span className="flex max-w-96 flex-col gap-0.5 whitespace-normal">
          <Link
            href={rowHref(row)}
            className={cn("font-bold wrap-anywhere underline-offset-4 hover:underline", ROW_LINK)}
          >
            {wording.describe(row)}
          </Link>
          {reason(row)}
        </span>
      ),
    },
    { key: "actor", header: t("columns.actor"), cell: actor },
    { key: "entity", header: t("columns.entity"), cell: item },
  ];
  const groupNames: Record<keyof typeof AUDIT_ENTITY_GROUPS, string> = {
    people: t("entityGroups.people"),
    events: t("entityGroups.events"),
    cards: t("entityGroups.cards"),
    taxonomy: t("entityGroups.taxonomy"),
  };
  const entityTypes = (Object.keys(groupNames) as (keyof typeof groupNames)[]).flatMap((group) =>
    AUDIT_ENTITY_GROUPS[group].map((type) => ({
      value: type,
      label: wording.entityType(type),
      group: groupNames[group],
    })),
  );
  const presets = auditPresets(new Date());
  const [newest, oldest] = [page.rows[0], page.rows.at(-1)];
  const exportQuery = new URLSearchParams({ ...query, locale }).toString();
  const chipLabel: Record<string, (value: string) => string> = {
    family: (value) => familyLabel(value),
    actor: (value) =>
      t("chips.actor", {
        value: filters.actor && "id" in filters.actor ? (page.rows[0]?.actorName ?? value) : value,
      }),
    entityType: (value) => wording.entityType(value),
    entity: (value) =>
      t("chips.entity", { value: filters.entity ? (page.rows[0]?.entityLabel ?? value) : value }),
    from: (value) => t("chips.from", { value: format.dateTime(new Date(value), "eventCardDate") }),
    to: (value) => t("chips.to", { value: format.dateTime(new Date(value), "eventCardDate") }),
  };
  const chips = Object.entries(query);
  const summary =
    chips.length === 0 ? (
      t("summaryAll")
    ) : (
      <span className="flex flex-wrap items-center gap-2">
        <span>{t("summaryFiltered")}</span>
        {chips.map(([key, value]) => (
          <Link
            key={key}
            href={href({ [key]: undefined, cursor: undefined })}
            aria-label={t("removeFilter", { filter: chipLabel[key]?.(value) ?? value })}
            className="inline-flex min-h-8 items-center gap-1 rounded-full bg-card px-3 text-xs font-semibold text-foreground"
          >
            <bdi>{chipLabel[key]?.(value) ?? value}</bdi>
            <XIcon aria-hidden className="size-3.5" />
          </Link>
        ))}
      </span>
    );
  const fieldNames: Record<(typeof ignored)[number], string> = {
    family: t("fields.family"),
    actor: t("fields.actor"),
    entityType: t("fields.entityType"),
    entity: t("fields.entity"),
    from: t("fields.from"),
    to: t("fields.to"),
  };
  const ignoredNames = ignored.map((key) => fieldNames[key]);
  const empty =
    chips.length === 0
      ? t("emptyAll")
      : filters.actor && "email" in filters.actor
        ? t("emptyEmail", { email: filters.actor.email })
        : t("empty");

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <div className="flex flex-col gap-1">
        <PageHeader title={t("title")} />
        <p className="max-w-3xl text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      <Card className="gap-4 p-3 lg:p-4">
        <NextIntlClientProvider messages={{ auditLog: { filters: messages.auditLog.filters } }}>
          <AuditFilterForm
            key={JSON.stringify(params)}
            query={query}
            families={[
              ...AUDIT_FAMILY_KEYS.map((family) => ({ value: family, label: familyLabel(family) })),
              { value: "other", label: familyLabel("other") },
            ]}
            entityTypes={entityTypes}
            presets={[
              { label: t("presets.today"), ...presets.today },
              { label: t("presets.week"), ...presets.week },
              { label: t("presets.month"), ...presets.month },
            ]}
            exportHref={page.rows.length ? `/api/admin/audit-log/export?${exportQuery}` : null}
          />
        </NextIntlClientProvider>
      </Card>
      {ignored.length ? (
        <p role="alert" className="rounded-md bg-warning/15 p-3 text-sm font-semibold">
          {t("ignored", { fields: ignoredNames.join(", "), count: ignored.length })}
        </p>
      ) : null}
      <DataTable
        caption={t("caption")}
        columns={columns}
        rows={page.rows}
        rowKey={(row) => row.id}
        rowHref={rowHref}
        summary={summary}
        mobile={{
          title: (row) => wording.describe(row),
          subtitle: (row) => (
            <span className="flex flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {when(row)}
                <bdi>{wording.actor(row)}</bdi>
                <span>
                  {wording.entityType(row.entityType)}
                  {row.entityLabel ? (
                    <>
                      {" · "}
                      <bdi className="wrap-anywhere">{row.entityLabel}</bdi>
                    </>
                  ) : null}
                </span>
              </span>
              {reason(row)}
            </span>
          ),
        }}
        empty={empty}
        emptyAction={chips.length ? { href: "/admin/audit-log", label: t("clearAll") } : null}
        pagination={{
          firstHref: page.previous ? href({}) : null,
          previous: page.previous
            ? {
                href: href({ cursor: encodeKeysetCursor(page.previous), back: "1" }),
                label: t("previous"),
              }
            : null,
          position:
            newest && oldest
              ? format.dateTimeRange(oldest.createdAt, newest.createdAt, "eventCardDate")
              : null,
          nextHref: page.next ? href({ cursor: encodeKeysetCursor(page.next) }) : null,
          firstLabel: t("first"),
          nextLabel: t("next"),
        }}
      />
    </div>
  );
}
