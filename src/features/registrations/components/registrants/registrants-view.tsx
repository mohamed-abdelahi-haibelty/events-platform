import {
  ArrowDownUpIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ShieldCheckIcon,
  XIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { Stat } from "@/components/stat";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button-variants";
import { REGISTRANTS, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { encodeKeysetCursor } from "@/lib/keyset-cursor";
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
import { activeFilterChips, contactLinks, pageNavigation } from "../../lib/registrant-display";
import { overviewNextStep } from "../../lib/overview";
import { initialsOf } from "@/features/profile/lib/initials";

import { getRegistrantLabels } from "../../registrant-labels";
import type { getRegistrantsView, RegistrantOrder } from "../../registrants";
import { ExportDialog } from "./export-dialog";
import { LiveRefresh } from "./live-refresh";
import { RegistrantFiltersBar } from "./registrant-filters";
import { RegistrantList } from "./registrant-list";
import { RegistrantsMessagesProvider } from "./registrants-messages-provider";
import { RegistrantsTracker } from "./registrants-tracker";
import { StatusLegend } from "./status-legend";

type Props = {
  view: NonNullable<Awaited<ReturnType<typeof getRegistrantsView>>>;
  filters: RegistrantFilters;
  order: RegistrantOrder;
  /** The page's number, carried with its cursor: it only labels the rows' range. */
  page: number;
  locale: Locale;
  /** The paid option offered to the organizer (`OptionOffer`), after the list. */
  offer?: React.ReactNode;
};

const PATHNAME = "/organizer/events/[id]/registrants" as const;
const CHIP =
  "inline-flex min-h-9 items-center gap-1.5 rounded-full bg-muted ps-3 pe-2 text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * The registrant list screen: summary tiles, filters, the live list, pagination,
 * exports and the privacy notice. From the event's first day the summary leads with
 * attendance and the header with check-in. Cell texts are built here, once, with the
 * same function as the exported files.
 */
export async function RegistrantsView({
  view,
  filters,
  order,
  page: pageNumber,
  locale,
  offer,
}: Props) {
  const t = await getTranslations("registrants");
  const labels = await getRegistrantLabels(locale);
  const { event, summary, columns, page, matching, live, now } = view;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const params = { id: event.id };
  const stage =
    event.status === "published" || event.status === "cancelled" || event.status === "archived"
      ? overviewNextStep({ ...event, status: event.status, now })
      : null;
  const eventDay = stage === "check-in";
  const attendance = eventDay || stage === "report";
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
  const rows = page.rows.map((row) => {
    const name = registrantName(row.sharedProfile);
    return {
      id: row.id,
      name: name || labels.cells.anonymised,
      initials: initialsOf({
        firstName: row.sharedProfile.first_name,
        lastName: row.sharedProfile.last_name,
        name,
      }),
      status: row.status,
      present: row.checkIns.length > 0,
      cells: columns.map((column) => cellText(row, column, context)),
      consentedAt: row.consentedAt ? format.dateTime(row.consentedAt, "emailDateTime") : null,
      policyVersion: row.consentPolicyVersion,
      contact: contactLinks({
        ...(row.sharedProfile.phone ? { phone: row.sharedProfile.phone } : {}),
        ...(row.sharedProfile.email ? { email: row.sharedProfile.email } : {}),
      }),
      // The check-in screen finds a person by phone, else by name.
      checkInQuery: row.sharedProfile.phone ?? name,
    };
  });
  const query = filtersToQuery(filters);
  const listQuery = order === "oldest" ? { ...query, order } : query;
  const filtered = Object.keys(query).length > 0;
  const nav = pageNavigation({
    page: pageNumber,
    previous: page.previousCursor,
    next: page.nextCursor,
  });
  const range = pageRange({
    page: nav.previous ? Math.max(pageNumber, 2) : 1,
    pageSize: REGISTRANTS.pageSize,
    shown: rows.length,
    total: matching,
  });
  const without = (keys: string[]) =>
    Object.fromEntries(Object.entries(listQuery).filter(([key]) => !keys.includes(key)));

  const choices = choiceFilterOptions(columns, locale, event.contentLocale);
  const day = (value: string) => format.dateTime(new Date(`${value}T12:00:00Z`), "eventDayMonth");
  const chips = activeFilterChips(filters).map((chip) => {
    const question = choices.find((choice) => choice.id === filters.question);
    const label =
      chip.kind === "source"
        ? t("chips.source", {
            value:
              filters.source === "walk_in" ? t("filters.sourceWalkIn") : t("filters.sourceOnline"),
          })
        : chip.kind === "from"
          ? t("chips.from", { date: day(filters.from ?? "") })
          : chip.kind === "to"
            ? t("chips.to", { date: day(filters.to ?? "") })
            : chip.kind === "answer"
              ? t("chips.answer", {
                  question: question?.label ?? "",
                  answer:
                    question?.options.find((option) => option.id === filters.option)?.label ?? "",
                })
              : t("chips.search", { text: filters.q ?? "" });
    return { kind: chip.kind, label, query: without(chip.remove) };
  });

  const pageLink = (extra: Record<string, string>) => ({
    pathname: PATHNAME,
    params,
    query: { ...listQuery, ...extra },
  });
  const quiet = cn(buttonVariants({ variant: "ghost" }), "bg-muted");

  return (
    <RegistrantsMessagesProvider>
      <RegistrantsTracker />
      <div className="flex flex-col gap-4">
        <Link
          href={{ pathname: "/organizer/events/[id]/overview", params }}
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
          <div className="flex flex-wrap gap-2">
            {eventDay ? (
              <Link
                href={{ pathname: "/organizer/events/[id]/check-in", params }}
                className={buttonVariants({ size: "md" })}
              >
                <CheckIcon aria-hidden />
                {t("openCheckIn")}
              </Link>
            ) : null}
            <ExportDialog
              eventId={event.id}
              query={query}
              matching={matching}
              prominent={!eventDay}
            />
          </div>
        </div>
        {/* Phones: one line, so the list starts on the first screen. */}
        <p className="text-small font-semibold md:hidden" data-testid="registrants-summary">
          {attendance
            ? t("summary.attendanceLine", {
                present: summary.present,
                registered: summary.confirmed,
              })
            : t("summary.line", {
                registered: summary.confirmed,
                cancelled: summary.cancelled,
              })}
          {" · "}
          {summary.remaining === null
            ? t("summary.unlimitedLine")
            : t("summary.remainingLine", { count: summary.remaining })}
        </p>
        <section
          aria-label={t("title")}
          className={cn("hidden gap-2.5 md:grid", attendance ? "md:grid-cols-3" : "md:grid-cols-2")}
        >
          {attendance ? (
            <Stat
              workspace
              label={t("summary.present")}
              value={format.number(summary.present)}
              delta={t("summary.presentOf", { count: summary.confirmed })}
            />
          ) : null}
          <Stat
            workspace
            tone={attendance ? "default" : "primary"}
            label={t("summary.confirmed")}
            value={format.number(summary.confirmed)}
            delta={t("summary.cancelledDelta", { count: summary.cancelled })}
          />
          <Stat
            workspace
            tone="lime"
            label={t("summary.remaining")}
            value={
              summary.remaining === null ? t("summary.unlimited") : format.number(summary.remaining)
            }
          />
        </section>
        <Card className="gap-4">
          <RegistrantFiltersBar
            eventId={event.id}
            query={listQuery}
            filters={filters}
            choices={choices}
          />
          {chips.length ? (
            <ul aria-label={t("chips.label")} className="flex flex-wrap gap-2">
              {chips.map((chip) => (
                <li key={chip.kind}>
                  <Link
                    href={{ pathname: PATHNAME, params, query: chip.query }}
                    aria-label={t("chips.remove", { label: chip.label })}
                    className={CHIP}
                  >
                    <bdi>{chip.label}</bdi>
                    <XIcon aria-hidden className="size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="text-small font-semibold" aria-live="polite">
              {rows.length
                ? t("range", {
                    start: format.number(range.start),
                    end: format.number(range.end),
                    total: format.number(matching),
                  })
                : t("results", { count: matching })}
            </p>
            <StatusLegend />
            {matching > 1 ? (
              <Link
                href={{
                  pathname: PATHNAME,
                  params,
                  query: order === "oldest" ? query : { ...query, order: "oldest" },
                }}
                aria-label={order === "oldest" ? t("order.showNewest") : t("order.showOldest")}
                className={cn(quiet, "ms-auto")}
              >
                <ArrowDownUpIcon aria-hidden />
                <span className="hidden sm:inline">
                  {order === "oldest" ? t("order.oldest") : t("order.newest")}
                </span>
              </Link>
            ) : null}
            <LiveRefresh live={live} updatedAt={format.dateTime(now, "eventTime")} />
          </div>
          {rows.length ? (
            <RegistrantList
              eventId={event.id}
              listKey={`${JSON.stringify(listQuery)}:${pageNumber}:${page.previousCursor ? encodeKeysetCursor(page.previousCursor) : ""}`}
              columns={listColumns}
              rows={rows}
              initiallyShown={initiallyShownColumns(columns.map((column) => column.key))}
              canCheckIn={eventDay}
            />
          ) : (
            <EmptyState
              message={filtered ? t("emptyFiltered") : t("empty")}
              action={
                filtered ? (
                  <Link
                    href={{
                      pathname: PATHNAME,
                      params,
                      query: order === "oldest" ? { order } : {},
                    }}
                    className={buttonVariants({ size: "md" })}
                  >
                    {t("filters.reset")}
                  </Link>
                ) : undefined
              }
            />
          )}
          {nav.start || nav.previous || nav.next ? (
            <nav className="flex flex-wrap justify-end gap-2">
              {nav.start ? (
                <Link href={pageLink({})} className={quiet}>
                  {t("firstPage")}
                </Link>
              ) : null}
              {nav.previous ? (
                <Link
                  href={pageLink(
                    "before" in nav.previous
                      ? {
                          before: encodeKeysetCursor(nav.previous.before),
                          page: String(nav.previous.page),
                        }
                      : {},
                  )}
                  className={quiet}
                >
                  <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
                  {t("previousPage")}
                </Link>
              ) : null}
              {nav.next ? (
                <Link
                  href={pageLink({
                    cursor: encodeKeysetCursor(nav.next.cursor),
                    page: String(nav.next.page),
                  })}
                  className={quiet}
                >
                  {t("nextPage")}
                  <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
                </Link>
              ) : null}
            </nav>
          ) : null}
        </Card>
        {offer}
        <p className="flex gap-3 rounded-md bg-brand-sky p-4 text-small font-medium">
          <ShieldCheckIcon aria-hidden className="size-5 shrink-0" />
          {t("privacy")}
        </p>
      </div>
    </RegistrantsMessagesProvider>
  );
}
