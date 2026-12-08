import { ChevronRightIcon, ClockIcon, ImageIcon, PlusIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { EmptyState } from "@/components/empty-state";
import { CloudImage } from "@/components/media/cloud-image";
import { StatusBadge, type Status } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { encodeKeysetCursor, type KeysetCursor } from "@/lib/keyset-cursor";
import { cn } from "@/lib/utils";

import { OWN_EVENT_VIEWS, type OwnEventView } from "../../lib/own-event-views";
import {
  OWN_EVENT_STATUSES,
  type OwnEvent,
  type OwnEventQuery,
  type countOwnEvents,
} from "../../owner-queries";

export const EVENT_BADGE: Record<OwnEvent["status"], Status> = {
  draft: "draft",
  submitted: "pending",
  published: "published",
  rejected: "rejected",
  cancelled: "cancelled",
  archived: "archived",
};

/** Status names, shared by the list and the editor. */
export async function eventStatusLabels(): Promise<Record<OwnEvent["status"], string>> {
  const t = await getTranslations("organizerEvents.status");
  return {
    draft: t("draft"),
    submitted: t("submitted"),
    published: t("published"),
    rejected: t("rejected"),
    cancelled: t("cancelled"),
    archived: t("archived"),
  };
}

type Props = {
  items: OwnEvent[];
  counts: Awaited<ReturnType<typeof countOwnEvents>>;
  query: OwnEventQuery;
  next: KeysetCursor | null;
  locale: Locale;
};

/** Desktop table columns (mockup: 38/16/16/18/12 %, the cover inside the first). */
const ROW_GRID = "lg:grid lg:grid-cols-[--spacing(21)_28fr_16fr_16fr_18fr_12fr] lg:items-center";

/** The longest title search the list accepts. */
export const OWN_EVENT_SEARCH_MAX = 100;

/**
 * The organizer's events in three tabs (upcoming, drafts, past) with a title search and,
 * behind "Filters", the statuses of the tab: status, date, registrations or the next
 * thing to do.
 */
export async function OwnEventList({ items, counts, query, next, locale }: Props) {
  const t = await getTranslations("organizerEvents");
  const status = await eventStatusLabels();
  const views: Record<OwnEventView, string> = {
    upcoming: t("views.upcoming"),
    drafts: t("views.drafts"),
    past: t("views.past"),
  };
  const { view, q } = query;
  // Tabs without events are left out (the current one always stays).
  const shownViews = OWN_EVENT_VIEWS.filter((entry) => entry === view || counts[entry] > 0);
  // Statuses present in this tab; the filter is offered only when there is a choice.
  const viewStatuses = OWN_EVENT_STATUSES.filter(
    (entry) => (counts.statuses[view][entry] ?? 0) > 0,
  );
  const keep = (extra: Record<string, string> = {}) => ({
    view,
    ...(q ? { q } : {}),
    ...extra,
  });
  const nextAction: Partial<Record<OwnEvent["status"], string>> = {
    draft: t("next.draft"),
    rejected: t("next.rejected"),
    archived: t("next.archived"),
  };
  const waiting = items.find((item) => item.status === "submitted");
  const chip =
    "inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-small font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
  return (
    <div className="flex flex-col gap-2.5 lg:gap-3.5">
      <nav aria-label={t("tabs")} className="-mx-3 [scrollbar-width:none] overflow-x-auto px-3">
        <ul className="flex gap-2">
          {shownViews.map((entry) => (
            <li key={entry}>
              <Link
                href={{
                  pathname: "/organizer/events",
                  query: { view: entry, ...(q ? { q } : {}) },
                }}
                aria-current={entry === view ? "page" : undefined}
                className={cn(
                  chip,
                  entry === view ? "bg-primary text-primary-foreground" : "bg-card",
                )}
              >
                {t("filter", { label: views[entry], count: counts[entry] })}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex flex-wrap items-start gap-2">
        <form
          role="search"
          action=""
          method="get"
          className="flex min-w-0 flex-1 gap-2 sm:max-w-md"
        >
          <input type="hidden" name="view" value={view} />
          <label htmlFor="event-search" className="sr-only">
            {t("search.label")}
          </label>
          <input
            id="event-search"
            name="q"
            type="search"
            defaultValue={q ?? ""}
            maxLength={OWN_EVENT_SEARCH_MAX}
            placeholder={t("search.placeholder")}
            className="h-11 min-w-0 flex-1 rounded-full bg-card px-4 text-small focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          />
          <button
            type="submit"
            className={cn(buttonVariants({ variant: "ghost" }), "h-11 bg-card")}
          >
            {t("search.submit")}
          </button>
        </form>
        {viewStatuses.length > 1 ? (
          <details className="group relative" open={query.status !== null}>
            <summary
              className={cn(
                chip,
                "h-11 cursor-pointer list-none bg-card [&::-webkit-details-marker]:hidden",
              )}
            >
              {query.status ? t("filtersActive", { label: status[query.status] }) : t("filters")}
            </summary>
            <ul className="mt-2 flex flex-wrap gap-2">
              {[null, ...viewStatuses].map((entry) => (
                <li key={entry ?? "all"}>
                  <Link
                    href={{
                      pathname: "/organizer/events",
                      query: keep(entry ? { status: entry } : {}),
                    }}
                    aria-current={entry === query.status ? "page" : undefined}
                    className={cn(
                      chip,
                      entry === query.status ? "bg-primary text-primary-foreground" : "bg-card",
                    )}
                  >
                    {entry
                      ? t("filter", {
                          label: status[entry],
                          count: counts.statuses[view][entry] ?? 0,
                        })
                      : t("allStatuses")}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      {items.length === 0 ? (
        <EmptyState
          message={
            q
              ? t("emptySearch", { q })
              : counts.all === 0
                ? t("empty")
                : query.status
                  ? t("emptyFilter")
                  : {
                      upcoming: t("emptyViews.upcoming"),
                      drafts: t("emptyViews.drafts"),
                      past: t("emptyViews.past"),
                    }[view]
          }
          action={
            <Link href="/organizer/events/new" className={buttonVariants({ variant: "secondary" })}>
              {t("create")}
            </Link>
          }
        />
      ) : (
        <div className="lg:rounded-lg lg:bg-card lg:px-4.5 lg:py-2">
          <div
            aria-hidden
            className={cn(
              ROW_GRID,
              "hidden border-b text-xs font-bold text-muted-foreground lg:grid [&>span]:px-3 [&>span]:py-2.5",
            )}
          >
            <span className="col-span-2">{t("columns.event")}</span>
            <span>{t("columns.date")}</span>
            <span>{t("columns.status")}</span>
            <span>{t("columns.follow")}</span>
          </div>
          <ul className="flex flex-col gap-2.5 lg:gap-0">
            {items.map((item) => {
              const format = getAppFormatter({ locale, timeZone: item.timezone });
              const detail =
                item.status === "published" || item.status === "cancelled"
                  ? t("registered", { count: item.registeredCount })
                  : item.status === "submitted" && item.submittedAt
                    ? t("sentOn", { date: format.dateTime(item.submittedAt, "eventDayMonth") })
                    : (nextAction[item.status] ?? "");
              return (
                <li key={item.id} className="lg:border-b lg:border-muted">
                  <Link
                    href={{ pathname: "/organizer/events/[id]/overview", params: { id: item.id } }}
                    className={cn(
                      "flex items-center gap-3 rounded-lg bg-card p-2 pe-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      ROW_GRID,
                      "lg:gap-0 lg:rounded-sm lg:px-0 lg:py-3 lg:text-sm",
                    )}
                  >
                    {item.coverPublicId ? (
                      <CloudImage
                        family="cover"
                        publicId={item.coverPublicId}
                        alt=""
                        sizes="92px"
                        className="h-16 w-23 shrink-0 overflow-hidden rounded-sm lg:order-1 lg:ms-3 lg:h-12 lg:w-18 lg:rounded-[8px]"
                      />
                    ) : (
                      <span
                        aria-hidden
                        className="flex h-16 w-23 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground lg:order-1 lg:ms-3 lg:h-12 lg:w-18 lg:rounded-[8px]"
                      >
                        <ImageIcon className="size-5" />
                      </span>
                    )}
                    {/* From `lg` its parts are the row's cells (title, date, status, follow-up). */}
                    <span className="flex min-w-0 flex-1 flex-col items-start gap-1 lg:contents">
                      <span className="flex lg:order-4 lg:px-3">
                        <StatusBadge
                          status={EVENT_BADGE[item.status]}
                          label={status[item.status]}
                        />
                      </span>
                      <span className="flex w-full min-w-0 flex-col gap-1 lg:order-2 lg:ps-2.5 lg:pe-3">
                        <span className="w-full truncate font-display font-extrabold lg:font-sans lg:font-bold">
                          {item.title}
                        </span>
                        {/* The team's reason: what to fix (returned) or why it went offline. */}
                        {item.moderationReason && item.status !== "published" ? (
                          <span className="line-clamp-2 text-xs font-semibold" dir="auto">
                            {/* Isolated: the reason may be in another script than the page. */}
                            {t("reason", { reason: `\u2068${item.moderationReason}\u2069` })}
                          </span>
                        ) : null}
                      </span>
                      <span className="text-xs text-muted-foreground lg:contents lg:text-sm lg:text-foreground">
                        <span className="lg:order-3 lg:px-3">
                          {format.dateTime(item.startsAt, "eventCardDate")}
                        </span>
                        <span className="lg:hidden"> · </span>
                        <span className="lg:order-5 lg:px-3">{detail}</span>
                      </span>
                    </span>
                    <ChevronRightIcon
                      aria-hidden
                      className="size-5 shrink-0 lg:hidden rtl:-scale-x-100"
                    />
                    <span aria-hidden className="hidden lg:order-6 lg:block lg:px-3">
                      <span className="inline-flex h-11 items-center rounded-full bg-muted px-4 font-bold">
                        {t("open")}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {next ? (
        <Link
          href={{
            pathname: "/organizer/events",
            query: keep({
              ...(query.status ? { status: query.status } : {}),
              cursor: encodeKeysetCursor(next),
            }),
          }}
          className={cn(buttonVariants({ variant: "secondary" }), "self-center")}
        >
          {t("more")}
        </Link>
      ) : null}

      {waiting ? (
        <p className="flex items-start gap-3 rounded-md bg-brand-peach p-4 text-small font-medium lg:items-center lg:gap-2.5 lg:rounded-[18px] lg:px-4.5 lg:py-3.5 lg:text-sm lg:font-normal">
          <ClockIcon aria-hidden className="mt-0.5 size-4.5 shrink-0 lg:mt-0" />
          {t("waiting", { title: waiting.title })}
        </p>
      ) : null}

      <Link
        href="/organizer/events/new"
        className={cn(buttonVariants({ width: "full" }), "lg:hidden")}
      >
        <PlusIcon aria-hidden />
        {t("create")}
      </Link>
    </div>
  );
}
