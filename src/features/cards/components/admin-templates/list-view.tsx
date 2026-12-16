import { PlusIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { DataTable, ROW_LINK, type DataTableColumn } from "@/components/admin/data-table";
import { getWaitLabels } from "@/components/admin/wait-labels";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { getPathname, Link } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, parseKeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

import { listArtworkSubmissions } from "../../artwork-queries";
import { TEMPLATE_TABS, templatesQuery, type TemplatesParams } from "../../lib/template-list";
import { getStandardTemplate, listCardTemplates } from "../../template-queries";
import { templateSample } from "../../template-samples";
import { TemplatePreview } from "../template-preview";
import { FoldBelowWide } from "./fold-below-wide";
import { previewSamples } from "./preview-data";
import { RequestRow } from "./request-row";
import { StageBadge } from "./stage-badge";

type TemplateRow = Extract<
  Awaited<ReturnType<typeof listCardTemplates>>,
  { ok: true }
>["value"]["rows"][number];

const STEP =
  "flex items-center gap-2 rounded-full bg-card py-1.5 ps-1.5 pe-3.5 text-small font-semibold";

/** Admin → Templates: the requests to prepare, the custom designs, and the standard card. */
export async function TemplatesListView({
  params,
  locale,
}: {
  params: TemplatesParams;
  locale: Locale;
}) {
  const t = await getTranslations("cardTemplates");
  const tabLabels: Record<(typeof TEMPLATE_TABS)[number], string> = {
    all: t("tabs.all"),
    changes: t("tabs.changes"),
    draft: t("tabs.draft"),
    waiting: t("tabs.waiting"),
    approved: t("tabs.approved"),
  };
  const tArtwork = await getTranslations("cardArtwork");
  const search = params.q ?? null;
  const header = (
    <div className="flex flex-col gap-2">
      <PageHeader
        title={t("title")}
        action={
          <Link
            href={{ pathname: "/admin/templates", query: { create: "1" } }}
            className={buttonVariants({ size: "md" })}
          >
            <PlusIcon aria-hidden />
            {t("newTemplate")}
          </Link>
        }
      />
      <p className="max-w-3xl text-sm text-muted-foreground">{t("intro")}</p>
      <ol aria-label={t("path.label")} className="flex flex-wrap gap-2">
        {[t("path.request"), t("path.draft"), t("path.approval"), t("path.live")].map(
          (step, index) => (
            <li key={step} className={STEP}>
              <span className="grid size-6 place-items-center rounded-full bg-foreground text-xs font-bold text-background">
                {index + 1}
              </span>
              {step}
            </li>
          ),
        )}
      </ol>
    </div>
  );
  const result = await listCardTemplates({
    tab: params.tab,
    search,
    cursor: parseKeysetCursor(params.cursor),
    back: params.back === "1",
  });
  if (!result.ok) {
    const tErrors = await getTranslations("errors");
    return (
      <div className="flex flex-col gap-gutter">
        {header}
        <EmptyState message={tErrors(result.code)} />
        <Link
          href={{ pathname: "/admin/templates", query: templatesQuery(params) }}
          className={buttonVariants({ variant: "secondary", className: "w-fit bg-muted" })}
        >
          {t("retry")}
        </Link>
      </div>
    );
  }
  const now = new Date();
  const [requests, standard, sample, wait] = await Promise.all([
    listArtworkSubmissions(locale, {
      cursor: parseKeysetCursor(params.requests),
      back: params.requestsBack === "1",
    }),
    getStandardTemplate(),
    templateSample(locale),
    getWaitLabels(locale),
  ]);
  const format = getAppFormatter({ locale });
  const { rows, counts, previous, next } = result.value;
  const href = (change: Partial<TemplatesParams>) => ({
    pathname: "/admin/templates" as const,
    query: templatesQuery({ ...params, cursor: undefined, back: undefined, ...change }),
  });
  const rowHref = (row: TemplateRow) => ({
    pathname: "/admin/templates" as const,
    query: { edit: row.id },
  });
  const usedBy = (row: TemplateRow) => (
    <span className={cn(row.usedBy === 0 && "text-muted-foreground")}>
      {t("usedByCount", { count: row.usedBy })}
    </span>
  );
  const columns: DataTableColumn<TemplateRow>[] = [
    {
      key: "template",
      header: t("columns.template"),
      className: "whitespace-normal",
      cell: (row) => (
        <Link
          href={rowHref(row)}
          className={cn("font-bold break-words underline-offset-4 hover:underline", ROW_LINK)}
        >
          <bdi>{row.name}</bdi>
        </Link>
      ),
    },
    {
      key: "organizer",
      header: t("columns.organizer"),
      className: "whitespace-normal",
      cell: (row) => <bdi>{row.organizerName ?? "—"}</bdi>,
    },
    { key: "status", header: t("columns.status"), cell: (row) => <StageBadge stage={row.stage} /> },
    { key: "usedBy", header: t("columns.usedBy"), cell: usedBy },
    {
      key: "updated",
      header: t("columns.updated"),
      className: "text-muted-foreground tabular-nums",
      cell: (row) => format.dateTime(row.touchedAt, "eventCardDate"),
    },
  ];
  const requestHref = (cursor: string, back: boolean) => ({
    pathname: "/admin/templates" as const,
    query: templatesQuery({ ...params, requests: cursor, requestsBack: back ? "1" : undefined }),
    hash: "artwork-requests",
  });
  const samples = standard ? await previewSamples({ organizer: undefined, locale }) : null;

  return (
    <div className="flex flex-col gap-gutter lg:gap-6">
      {header}
      <section
        className="flex min-w-0 scroll-mt-4 flex-col gap-3"
        aria-labelledby="artwork-requests-title"
        id="artwork-requests"
        data-testid="artwork-requests"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="artwork-requests-title" className="font-display text-h3 font-extrabold">
            {tArtwork("admin.title")}
          </h2>
          <p className="text-sm font-semibold text-muted-foreground">
            {tArtwork("admin.summary", { count: requests.total })}
          </p>
        </div>
        {requests.rows.length === 0 ? (
          <p className="rounded-lg bg-card p-tile text-small text-muted-foreground">
            {tArtwork("admin.empty")}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {requests.rows.map((request) => (
              <RequestRow
                key={request.id}
                request={request}
                sample={sample}
                wait={wait}
                format={format}
                now={now}
              />
            ))}
          </ul>
        )}
        {requests.previous || requests.next ? (
          <nav className="flex flex-wrap gap-2" aria-label={tArtwork("admin.title")}>
            {requests.previous ? (
              <Link
                href={requestHref(encodeKeysetCursor(requests.previous), true)}
                className={buttonVariants({ variant: "secondary", className: "bg-muted" })}
              >
                {tArtwork("admin.previous")}
              </Link>
            ) : null}
            {requests.next ? (
              <Link
                href={requestHref(encodeKeysetCursor(requests.next), false)}
                className={buttonVariants({ variant: "secondary", className: "ms-auto bg-muted" })}
              >
                {tArtwork("admin.next")}
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>

      <div className="grid items-start gap-gutter xl:grid-cols-[minmax(0,1fr)_23rem] xl:gap-6">
        <section className="flex min-w-0 flex-col gap-3" aria-labelledby="templates-title">
          <h2 id="templates-title" className="font-display text-h3 font-extrabold">
            {t("list")}
          </h2>
          <DataTable
            caption={t("list")}
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            rowHref={rowHref}
            mobile={{
              title: (row) => <bdi>{row.name}</bdi>,
              subtitle: (row) => (
                <span className="flex flex-col gap-1 pt-0.5">
                  <span>
                    <bdi>{row.organizerName ?? "—"}</bdi> · {usedBy(row)}
                  </span>
                  <span>
                    <StageBadge stage={row.stage} />
                  </span>
                </span>
              ),
            }}
            filters={{
              label: t("byStage"),
              links: TEMPLATE_TABS.map((tab) => ({
                label: tabLabels[tab],
                href: href({ tab }),
                current: params.tab === tab,
                count: format.number(counts[tab]),
                waiting: tab === "changes" && counts.changes > 0,
              })),
            }}
            search={{
              action: getPathname({ href: "/admin/templates", locale }),
              keep: templatesQuery({ ...params, q: undefined, cursor: undefined }),
              defaultValue: search ?? "",
              label: t("search"),
              placeholder: t("searchPlaceholder"),
              submitLabel: t("searchButton"),
            }}
            summary={t("summary", { count: counts[params.tab] })}
            empty={search || params.tab !== "all" ? t("empty.filtered") : t("empty.all")}
            emptyAction={
              search || params.tab !== "all"
                ? { href: href({ tab: "all", q: undefined }), label: t("empty.clear") }
                : null
            }
            pagination={{
              firstHref: previous ? href({}) : null,
              previous: previous
                ? {
                    href: href({ cursor: encodeKeysetCursor(previous), back: "1" }),
                    label: t("previous"),
                  }
                : null,
              nextHref: next ? href({ cursor: encodeKeysetCursor(next) }) : null,
              firstLabel: t("first"),
              nextLabel: t("next"),
            }}
          />
        </section>

        {standard && samples ? (
          <section
            className="flex min-w-0 flex-col gap-3 rounded-lg bg-card p-tile xl:sticky xl:top-4"
            aria-labelledby="standard-title"
            data-template="standard"
          >
            <div className="flex flex-col gap-1">
              <h2 id="standard-title" className="font-display text-h3 font-extrabold">
                {t("standard.title")}
              </h2>
              <p className="text-small text-muted-foreground">
                {t("standard.hint")} {t("standard.upcoming", { count: standard.upcomingEvents })}
              </p>
            </div>
            <Link
              href={{ pathname: "/admin/templates", query: { edit: standard.id } }}
              className={buttonVariants({ variant: "secondary", className: "w-fit bg-muted" })}
            >
              {t("standard.edit")}
            </Link>
            <FoldBelowWide label={t("standard.show")}>
              <TemplatePreview template={standard.live} samples={samples} />
            </FoldBelowWide>
          </section>
        ) : null}
      </div>
    </div>
  );
}
