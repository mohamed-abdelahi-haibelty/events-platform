import { ChevronLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { entityHref, getAuditWording } from "@/features/audit/components/describe";
import { familyOf } from "@/features/audit/lib/families";
import { getAuditEntry } from "@/features/audit/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auditLog.detail");
  return { title: t("title") };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-border py-2 sm:flex-row sm:gap-4">
      <dt className="text-small font-semibold text-muted-foreground sm:w-48 sm:shrink-0">
        {label}
      </dt>
      <dd className="min-w-0 text-small wrap-anywhere">{children}</dd>
    </div>
  );
}

/** One log entry: what, who, on which item, when, and its recorded details. */
export default async function AdminAuditEntryPage({
  params,
}: PageProps<"/[locale]/admin/audit-log/[id]">) {
  const { id } = await params;
  const locale = (await getLocale()) as Locale;
  const entry = await getAuditEntry(id, locale);
  if (!entry) notFound();
  const t = await getTranslations("auditLog.detail");
  const wording = await getAuditWording(locale);
  const format = getAppFormatter({ locale });
  const family = familyOf(entry.action);
  const target = entityHref(entry);
  const { metadata } = entry;
  const filters = Object.entries(metadata.filters ?? {});
  const hasDetails =
    metadata.count !== undefined ||
    metadata.format !== undefined ||
    metadata.reason !== undefined ||
    metadata.from !== undefined ||
    metadata.to !== undefined ||
    metadata.relatedId !== undefined ||
    filters.length > 0;
  const linkClass = "font-bold underline underline-offset-4";

  return (
    <div className="flex flex-col gap-gutter lg:gap-4">
      <Link href="/admin/audit-log" className="inline-flex items-center gap-1 text-small font-bold">
        <ChevronLeftIcon aria-hidden className="size-4 rtl:-scale-x-100" />
        {t("back")}
      </Link>
      <PageHeader title={wording.describe(entry)} />
      <Card className="gap-0 p-4">
        <dl>
          <Row label={t("when")}>
            <time dateTime={entry.createdAt.toISOString()}>
              {format.dateTime(entry.createdAt, "adminDateTime")}
            </time>
          </Row>
          <Row label={t("code")}>
            <code dir="ltr">{entry.action}</code>
          </Row>
          <Row label={t("family")}>{family ? wording.families[family] : t("noFamily")}</Row>
          <Row label={t("actor")}>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <bdi>{wording.actor(entry)}</bdi>
              <span className="text-muted-foreground">{wording.role(entry)}</span>
              {entry.actorId ? (
                <Link
                  href={{ pathname: "/admin/audit-log", query: { actor: entry.actorId } }}
                  className={linkClass}
                >
                  {t("filterActor")}
                </Link>
              ) : null}
            </span>
          </Row>
          <Row label={t("entity")}>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{wording.entityType(entry.entityType)}</span>
              {entry.entityLabel ? <bdi>{entry.entityLabel}</bdi> : null}
              {target ? (
                <Link href={target} className={linkClass}>
                  {t("open")}
                </Link>
              ) : null}
              <Link
                href={{
                  pathname: "/admin/audit-log",
                  query: { entityType: entry.entityType, entity: entry.entityId },
                }}
                className={linkClass}
              >
                {t("filterEntity")}
              </Link>
            </span>
          </Row>
          <Row label={t("entityId")}>
            <code dir="ltr">{entry.entityId}</code>
          </Row>
        </dl>
      </Card>
      <Card className="gap-0 p-4">
        <h2 className="pb-2 font-display text-h3">{t("metadata")}</h2>
        {hasDetails ? (
          <dl>
            {metadata.count !== undefined ? (
              <Row label={t("count")}>{format.number(metadata.count)}</Row>
            ) : null}
            {metadata.format ? (
              <Row label={t("format")}>{wording.formats[metadata.format]}</Row>
            ) : null}
            {metadata.reason ? (
              <Row label={t("reason")}>
                <span className="whitespace-pre-line">{metadata.reason}</span>
              </Row>
            ) : null}
            {metadata.from ? (
              <Row label={t("from")}>
                <code dir="ltr">{metadata.from}</code>
              </Row>
            ) : null}
            {metadata.to ? (
              <Row label={t("to")}>
                <code dir="ltr">{metadata.to}</code>
              </Row>
            ) : null}
            {metadata.relatedId ? (
              <Row label={t("related")}>
                <code dir="ltr">{metadata.relatedId}</code>
              </Row>
            ) : null}
            {filters.length > 0 ? (
              <Row label={t("filtersUsed")}>
                <code dir="ltr">
                  {filters.map(([key, value]) => `${key}=${String(value)}`).join(" · ")}
                </code>
              </Row>
            ) : null}
          </dl>
        ) : (
          <p className="text-small text-muted-foreground">{t("none")}</p>
        )}
      </Card>
    </div>
  );
}
