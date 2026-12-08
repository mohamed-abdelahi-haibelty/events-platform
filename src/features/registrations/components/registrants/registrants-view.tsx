import { ArrowLeftIcon, ArrowRightIcon, ShieldCheckIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { Stat } from "@/components/stat";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button-variants";
import { REGISTRANTS, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, type KeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

import {
  cellText,
  choiceFilterOptions,
  columnLabel,
  filtersToQuery,
  initiallyShownColumns,
  pageRange,
  registrantName,
  type RegistrantFilters,
} from "../../lib/registrants";
import { initialsOf } from "@/features/profile/lib/initials";

import { getRegistrantLabels } from "../../registrant-labels";
import type { getRegistrantsView } from "../../registrants";
import { ExportDialog } from "./export-dialog";
import { LiveRefresh } from "./live-refresh";
import { RegistrantFiltersBar } from "./registrant-filters";
import { RegistrantList } from "./registrant-list";
import { RegistrantsMessagesProvider } from "./registrants-messages-provider";
import { RegistrantsTracker } from "./registrants-tracker";

type Props = {
  view: NonNullable<Awaited<ReturnType<typeof getRegistrantsView>>>;
  filters: RegistrantFilters;
  cursor: KeysetCursor | null;
  /** The page's number, carried with its cursor: it only labels the rows' range. */
  page: number;
  locale: Locale;
};

/**
 * The registrant list screen: summary tiles, filters, the live list, pagination,
 * exports and the privacy notice. Cell texts are built here, once, with the same
 * function as the exported files.
 */
export async function RegistrantsView({ view, filters, cursor, page: pageNumber, locale }: Props) {
  const t = await getTranslations("registrants");
  const labels = await getRegistrantLabels(locale);
  const { event, summary, columns, page, matching, live } = view;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const context = {
    locale,
    contentLocale: event.contentLocale,
    timeZone: event.timeZone,
    dayCount: event.dayCount,
    labels: labels.cells,
  };
  const listColumns = columns.map((column) => ({
    key: column.key,
    label: columnLabel(column, labels.columns, context),
  }));
  const rows = page.rows.map((row) => ({
    id: row.id,
    name: registrantName(row.sharedProfile) || labels.cells.anonymised,
    initials: initialsOf({
      firstName: row.sharedProfile.first_name,
      lastName: row.sharedProfile.last_name,
      name: registrantName(row.sharedProfile),
    }),
    status: row.status,
    present: row.checkIns.length > 0,
    cells: columns.map((column) => cellText(row, column, context)),
    consentedAt: row.consentedAt ? format.dateTime(row.consentedAt, "emailDateTime") : null,
    policyVersion: row.consentPolicyVersion,
  }));
  const query = filtersToQuery(filters);
  const pathname = "/organizer/events/[id]/registrants" as const;
  const filtered = Object.keys(query).length > 0;
  const range = pageRange({
    page: cursor ? pageNumber : 1,
    pageSize: REGISTRANTS.pageSize,
    shown: rows.length,
    total: matching,
  });

  return (
    <RegistrantsMessagesProvider>
      <RegistrantsTracker />
      <div className="flex flex-col gap-4">
        <Link
          href={{ pathname: "/organizer/events/[id]/overview", params: { id: event.id } }}
          className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
          aria-label={t("back")}
        >
          <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
        </Link>
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="font-display text-h1">{t("title")}</h1>
            <p className="text-small text-muted-foreground">
              <bdi>{event.title}</bdi> · {format.dateTime(event.startsAt, "eventCardDate")}
            </p>
          </div>
          <ExportDialog eventId={event.id} query={query} matching={matching} />
        </div>
        {/* Phones: one line, so the list starts on the first screen. */}
        <p className="text-small font-semibold md:hidden" data-testid="registrants-summary">
          {t("summary.line", {
            registered: summary.confirmed,
            cancelled: summary.cancelled,
          })}
          {" · "}
          {summary.remaining === null
            ? t("summary.unlimitedLine")
            : t("summary.remainingLine", { count: summary.remaining })}
        </p>
        <section aria-label={t("title")} className="hidden gap-2.5 md:grid md:grid-cols-3">
          <Stat workspace label={t("summary.confirmed")} value={format.number(summary.confirmed)} />
          <Stat
            workspace
            tone="default"
            label={t("summary.cancelled")}
            value={format.number(summary.cancelled)}
          />
          <Stat
            workspace
            tone="lime"
            className="col-span-2 md:col-span-1"
            label={t("summary.remaining")}
            value={
              summary.remaining === null ? t("summary.unlimited") : format.number(summary.remaining)
            }
          />
        </section>
        <Card className="gap-4">
          <RegistrantFiltersBar
            eventId={event.id}
            query={query}
            filters={filters}
            choices={choiceFilterOptions(columns, locale, event.contentLocale)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-small font-semibold" aria-live="polite">
              {rows.length
                ? t("range", {
                    start: format.number(range.start),
                    end: format.number(range.end),
                    total: format.number(matching),
                  })
                : t("results", { count: matching })}
            </p>
            <LiveRefresh live={live} />
          </div>
          <p className="text-small text-muted-foreground">{t("legend")}</p>
          {rows.length ? (
            <RegistrantList
              key={`${JSON.stringify(query)}:${cursor ? encodeKeysetCursor(cursor) : ""}`}
              columns={listColumns}
              rows={rows}
              initiallyShown={initiallyShownColumns(columns.map((column) => column.key))}
            />
          ) : (
            <EmptyState message={filtered ? t("emptyFiltered") : t("empty")} />
          )}
          {cursor || page.nextCursor ? (
            <nav className="flex flex-wrap justify-end gap-2">
              {cursor ? (
                <Link
                  href={{ pathname, params: { id: event.id }, query }}
                  className={buttonVariants({ variant: "ghost", className: "bg-muted" })}
                >
                  <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
                  {t("firstPage")}
                </Link>
              ) : null}
              {page.nextCursor ? (
                <Link
                  href={{
                    pathname,
                    params: { id: event.id },
                    query: {
                      ...query,
                      cursor: encodeKeysetCursor(page.nextCursor),
                      page: String((cursor ? pageNumber : 1) + 1),
                    },
                  }}
                  className={buttonVariants({ variant: "ghost", className: "bg-muted" })}
                >
                  {t("nextPage")}
                  <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
                </Link>
              ) : null}
            </nav>
          ) : null}
        </Card>
        <p className="flex gap-3 rounded-md bg-brand-sky p-4 text-small font-medium">
          <ShieldCheckIcon aria-hidden className="size-5 shrink-0" />
          {t("privacy")}
        </p>
      </div>
    </RegistrantsMessagesProvider>
  );
}
