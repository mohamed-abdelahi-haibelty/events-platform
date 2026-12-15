import {
  ChevronRightIcon,
  ClockIcon,
  ImageIcon,
  PlusIcon,
  SearchIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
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

import { deleteDraftAction } from "../../lifecycle-actions";
import { OWN_EVENT_VIEWS, type OwnEventView } from "../../lib/own-event-views";
import {
  OWN_EVENT_STATUSES,
  type OwnEvent,
  type OwnEventQuery,
  type OwnEventStatus,
  type countOwnEvents,
} from "../../owner-queries";
import { DeleteDraftButton } from "./delete-draft-button";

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

type Counts = Awaited<ReturnType<typeof countOwnEvents>>;

type Props = {
  items: OwnEvent[];
  /** Every event of the organizer, per tab and status. */
  counts: Counts;
  /** While searching: the events whose title matches, per tab and status. */
  found: Counts | null;
  query: OwnEventQuery;
  next: KeysetCursor | null;
  locale: Locale;
};

/** Desktop table columns (38/16/16/18/12 %, the cover inside the first). */
const ROW_GRID = "lg:grid lg:grid-cols-[--spacing(21)_28fr_16fr_16fr_18fr_12fr] lg:items-center";

/** The longest title search the list accepts. */
export const OWN_EVENT_SEARCH_MAX = 100;

const PATHNAME = "/organizer/events" as const;

const FOCUS = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const CHIP = cn(
  "inline-flex h-11 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-small font-semibold tabular-nums transition-colors duration-180 ease-out-soft motion-reduce:transition-none",
  FOCUS,
);

/**
 * The organizer's events in three tabs (upcoming, drafts, past) under the events that
 * need them (returned by the team, waiting for its check). A search looks through every
 * tab, and the tabs then count its results; behind "Filters", the statuses of the tab.
 */
export async function OwnEventList({ items, counts, found, query, next, locale }: Props) {
  const t = await getTranslations("organizerEvents");
  const status = await eventStatusLabels();
  const views: Record<OwnEventView, string> = {
    upcoming: t("views.upcoming"),
    drafts: t("views.drafts"),
    past: t("views.past"),
  };
  const { view, q } = query;
  const tabCounts = found ?? counts;
  // While searching, "All" comes first. Tabs without events are left out (the current one stays).
  const tabs: (OwnEventView | null)[] = [
    ...(q ? [null] : []),
    ...OWN_EVENT_VIEWS.filter((entry) => entry === view || tabCounts[entry] > 0),
  ];
  // Statuses present in this tab; the filter is offered only when there is a choice.
  const viewStatuses = view
    ? OWN_EVENT_STATUSES.filter((entry) => (tabCounts.statuses[view][entry] ?? 0) > 0)
    : [];
  const keep = (extra: Record<string, string> = {}) => ({
    ...(view ? { view } : {}),
    ...(q ? { q } : {}),
    ...extra,
  });
  const resultCount = !found
    ? 0
    : !view
      ? found.all
      : query.status
        ? (found.statuses[view][query.status] ?? 0)
        : found[view];
  const deletable = items.some((entry) => entry.status === "draft");
  const clearSearch = { pathname: PATHNAME, query: view ? { view } : {} };

  return (
    <div className="flex flex-col gap-3 lg:gap-4">
      <Attention counts={counts} query={query} />

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <nav aria-label={t("tabs")} className="-mx-3 [scrollbar-width:none] overflow-x-auto px-3">
          <ul className="flex gap-2">
            {tabs.map((entry) => {
              const current = entry === view;
              return (
                <li key={entry ?? "all"}>
                  <Link
                    href={{
                      pathname: PATHNAME,
                      query: { ...(entry ? { view: entry } : {}), ...(q ? { q } : {}) },
                    }}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      CHIP,
                      current ? "bg-primary text-primary-foreground" : "bg-card hover:bg-primary/8",
                    )}
                  >
                    {t("filter", {
                      label: entry ? views[entry] : t("views.all"),
                      count: entry ? tabCounts[entry] : tabCounts.all,
                    })}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <form role="search" action="" method="get" className="relative flex min-w-0 lg:w-80">
          <label htmlFor="event-search" className="sr-only">
            {t("search.label")}
          </label>
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute start-4 top-1/2 size-4.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            id="event-search"
            name="q"
            type="search"
            defaultValue={q ?? ""}
            maxLength={OWN_EVENT_SEARCH_MAX}
            placeholder={t("search.placeholder")}
            className={cn(
              "h-11 w-full min-w-0 rounded-full bg-card ps-11 text-small placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none",
              q ? "pe-12" : "pe-4",
              FOCUS,
            )}
          />
          {q ? (
            <Link
              href={clearSearch}
              aria-label={t("search.clear")}
              className={cn(
                "absolute end-0 top-0 flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground",
                FOCUS,
              )}
            >
              <XIcon aria-hidden className="size-4.5" />
            </Link>
          ) : null}
          <button type="submit" className="sr-only">
            {t("search.submit")}
          </button>
        </form>
      </div>

      {view && viewStatuses.length > 1 ? (
        <StatusFilter
          view={view}
          current={query.status}
          statuses={viewStatuses}
          counts={tabCounts}
          labels={status}
          keep={keep}
        />
      ) : null}

      {q && items.length > 0 ? (
        <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-small text-muted-foreground">
          <span>{t("results", { count: resultCount, q })}</span>
          <Link
            href={clearSearch}
            className={cn(
              "font-semibold text-foreground underline decoration-1 underline-offset-4 hover:decoration-2",
              FOCUS,
            )}
          >
            {t("search.clear")}
          </Link>
        </p>
      ) : null}

      {items.length === 0 ? (
        <Empty counts={counts} found={found} query={query} />
      ) : (
        <div className="lg:rounded-lg lg:bg-card lg:p-2">
          <div
            aria-hidden
            className={cn(
              ROW_GRID,
              "hidden border-b text-xs font-bold text-muted-foreground lg:grid [&>span]:px-3 [&>span]:py-2.5",
              // The room of the delete buttons, so titles stay above their cells.
              deletable && "lg:me-12.5",
            )}
          >
            <span className="col-span-2">{t("columns.event")}</span>
            <span>{t("columns.date")}</span>
            <span>{t("columns.status")}</span>
            <span>{t("columns.follow")}</span>
          </div>
          <ul className="flex flex-col gap-2.5 lg:gap-0.5 lg:pt-1">
            {items.map((item) => (
              <EventRow
                key={item.id}
                item={item}
                locale={locale}
                labels={status}
                deletable={deletable}
              />
            ))}
          </ul>
        </div>
      )}

      {next ? (
        <Link
          href={{
            pathname: PATHNAME,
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

/**
 * The events that need the organizer, whatever the tab: returned by the team (to fix and
 * send again) and waiting for its check. Each leads to its drafts filter.
 */
async function Attention({ counts, query }: { counts: Counts; query: OwnEventQuery }) {
  const t = await getTranslations("organizerEvents.attention");
  const notices = (["rejected", "submitted"] as const)
    .map((entry) => ({ status: entry, count: counts.statuses.drafts[entry] ?? 0 }))
    .filter(
      ({ status, count }) => count > 0 && !(query.view === "drafts" && query.status === status),
    );
  if (notices.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2">
      {notices.map(({ status, count }) => {
        const returned = status === "rejected";
        const Icon = returned ? TriangleAlertIcon : ClockIcon;
        return (
          <li key={status}>
            <Link
              href={{ pathname: PATHNAME, query: { view: "drafts", status } }}
              className={cn(
                "group flex items-center gap-3 rounded-lg p-3 pe-4 transition-transform duration-180 ease-out-soft hover:-translate-y-0.5 motion-reduce:transition-none lg:px-4",
                returned ? "bg-card" : "bg-brand-peach",
                FOCUS,
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full",
                  returned ? "bg-destructive text-destructive-foreground" : "bg-card",
                )}
              >
                <Icon className="size-4.5" />
              </span>
              <span className="min-w-0 flex-1 text-small font-semibold text-pretty lg:text-sm">
                {returned ? t("rejected", { count }) : t("submitted", { count })}
              </span>
              <span className="flex shrink-0 items-center gap-0.5 text-small font-bold">
                {t("see")}
                <ChevronRightIcon
                  aria-hidden
                  className="size-4 transition-transform duration-180 ease-out-soft group-hover:translate-x-0.5 motion-reduce:transition-none rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The statuses of the current tab, behind "Filters" (open while one is chosen). */
async function StatusFilter({
  view,
  current,
  statuses,
  counts,
  labels,
  keep,
}: {
  view: OwnEventView;
  current: OwnEventStatus | null;
  statuses: OwnEventStatus[];
  counts: Counts;
  labels: Record<OwnEvent["status"], string>;
  keep: (extra?: Record<string, string>) => Record<string, string>;
}) {
  const t = await getTranslations("organizerEvents");
  return (
    <details className="group" open={current !== null}>
      <summary
        className={cn(
          CHIP,
          "w-fit cursor-pointer list-none bg-card hover:bg-primary/8 [&::-webkit-details-marker]:hidden",
        )}
      >
        {current ? t("filtersActive", { label: labels[current] }) : t("filters")}
      </summary>
      <ul className="mt-2 flex flex-wrap gap-2">
        {[null, ...statuses].map((entry) => (
          <li key={entry ?? "all"}>
            <Link
              href={{ pathname: PATHNAME, query: keep(entry ? { status: entry } : {}) }}
              aria-current={entry === current ? "page" : undefined}
              className={cn(
                CHIP,
                entry === current
                  ? "bg-primary text-primary-foreground"
                  : "bg-card hover:bg-primary/8",
              )}
            >
              {entry
                ? t("filter", { label: labels[entry], count: counts.statuses[view][entry] ?? 0 })
                : t("allStatuses")}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * Why the list is empty, and the way on: search the other tabs (when they have matches)
 * or clear the search, drop the filter, or create.
 */
async function Empty({
  counts,
  found,
  query,
}: {
  counts: Counts;
  found: Counts | null;
  query: OwnEventQuery;
}) {
  const t = await getTranslations("organizerEvents");
  const { view, q } = query;
  const secondary = buttonVariants({ variant: "secondary" });
  if (q)
    return (
      <EmptyState
        message={t("emptySearch", { q })}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {view && found && found.all > 0 ? (
              <Link
                href={{ pathname: PATHNAME, query: { q } }}
                className={cn(secondary, "bg-primary text-primary-foreground")}
              >
                {t("searchEverywhere")}
              </Link>
            ) : null}
            <Link href={{ pathname: PATHNAME, query: view ? { view } : {} }} className={secondary}>
              {t("search.clear")}
            </Link>
          </div>
        }
      />
    );
  if (query.status && view)
    return (
      <EmptyState
        message={t("emptyFilter")}
        action={
          <Link href={{ pathname: PATHNAME, query: { view } }} className={secondary}>
            {t("allStatuses")}
          </Link>
        }
      />
    );
  const views: Record<OwnEventView, string> = {
    upcoming: t("emptyViews.upcoming"),
    drafts: t("emptyViews.drafts"),
    past: t("emptyViews.past"),
  };
  return (
    <EmptyState
      message={counts.all === 0 || !view ? t("empty") : views[view]}
      action={
        <Link href="/organizer/events/new" className={secondary}>
          {t("create")}
        </Link>
      }
    />
  );
}

/**
 * One event: a card on phones, a table row from `lg`. Reading order is title, date,
 * status, follow-up; the desktop cells are placed with `order`.
 */
async function EventRow({
  item,
  locale,
  labels,
  deletable,
}: {
  item: OwnEvent;
  locale: Locale;
  labels: Record<OwnEvent["status"], string>;
  /** The list holds drafts: every row keeps the room of their delete button. */
  deletable: boolean;
}) {
  const t = await getTranslations("organizerEvents");
  const te = await getTranslations("eventEditor");
  const format = getAppFormatter({ locale, timeZone: item.timezone });
  const live = item.status === "published" || item.status === "cancelled";
  const nextAction: Partial<Record<OwnEvent["status"], string>> = {
    draft: t("next.draft"),
    rejected: t("next.rejected"),
    archived: t("next.archived"),
  };
  const detail = live
    ? item.capacity
      ? t("capacity", { count: item.registeredCount, capacity: item.capacity })
      : t("registered", { count: item.registeredCount })
    : item.status === "submitted" && item.submittedAt
      ? t("sentOn", { date: format.dateTime(item.submittedAt, "eventDayMonth") })
      : (nextAction[item.status] ?? "");
  const fill =
    live && item.capacity
      ? Math.min(100, Math.round((item.registeredCount / item.capacity) * 100))
      : null;
  // Which events have a paid option, which wait for the agency's call, and which
  // upcoming published events still check people in without a QR card.
  // The page read the session and called connection() first: the clock is safe here.
  const upcomingLive = item.status === "published" && item.startsAt > new Date();
  const chips = [
    ...(item.qrEnabled
      ? [{ key: "qr", label: t("optionChips.qrActive"), tone: "bg-brand-green text-white" }]
      : []),
    ...(item.customCardEnabled
      ? [{ key: "card", label: t("optionChips.cardActive"), tone: "bg-brand-green text-white" }]
      : []),
    ...(item.optionsPending
      ? [
          {
            key: "pending",
            label: t("optionChips.pending"),
            tone: "bg-warning text-warning-foreground",
          },
        ]
      : []),
    ...(!item.qrEnabled && !item.optionsPending && upcomingLive
      ? [{ key: "offer", label: t("optionChips.qrOffer"), tone: "bg-brand-lime text-foreground" }]
      : []),
  ];
  const thumb =
    "h-16 w-23 shrink-0 overflow-hidden rounded-sm lg:order-1 lg:ms-3 lg:h-12 lg:w-18 lg:rounded-xs";

  return (
    <li className="flex items-stretch gap-1.5 lg:items-center">
      <Link
        href={{ pathname: "/organizer/events/[id]/overview", params: { id: item.id } }}
        className={cn(
          "group flex min-w-0 flex-1 items-center gap-3 rounded-lg bg-card p-2 pe-3 transition-colors duration-180 ease-out-soft motion-reduce:transition-none",
          FOCUS,
          ROW_GRID,
          "lg:gap-0 lg:rounded-md lg:px-0 lg:py-2.5 lg:text-sm lg:hover:bg-muted",
        )}
      >
        {item.coverPublicId ? (
          <CloudImage
            family="cover"
            publicId={item.coverPublicId}
            alt=""
            sizes="92px"
            className={thumb}
          />
        ) : (
          <span
            aria-hidden
            className={cn(thumb, "flex items-center justify-center bg-muted text-muted-foreground")}
          >
            <ImageIcon className="size-5" />
          </span>
        )}
        {/* From `lg` its parts are the row's cells. */}
        <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5 lg:contents">
          <span className="flex w-full min-w-0 flex-col gap-1 lg:order-2 lg:ps-3 lg:pe-3">
            {/* On a desktop row the chips sit beside the title, which stays centred. */}
            <span className="flex min-w-0 flex-col gap-1 lg:flex-row lg:items-center lg:gap-2">
              <span
                dir="auto"
                className="line-clamp-2 font-display font-extrabold text-balance lg:line-clamp-1 lg:min-w-0 lg:font-sans lg:font-bold"
              >
                {item.title}
              </span>
              {chips.length > 0 ? (
                <span
                  role="group"
                  className="flex flex-wrap gap-1 lg:shrink-0 lg:flex-nowrap"
                  aria-label={t("optionChips.label")}
                >
                  {chips.map((chip) => (
                    <span
                      key={chip.key}
                      data-option-chip={chip.key}
                      className={cn(
                        "inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-bold",
                        chip.tone,
                      )}
                    >
                      {chip.label}
                    </span>
                  ))}
                </span>
              ) : null}
            </span>
            {/* The team's reason: what to fix (returned) or why it went offline. */}
            {item.moderationReason && item.status !== "published" ? (
              <span className="line-clamp-2 text-xs font-semibold text-destructive" dir="auto">
                {/* Isolated: the reason may be in another script than the page. */}
                {t("reason", { reason: `⁨${item.moderationReason}⁩` })}
              </span>
            ) : null}
          </span>
          <span className="flex flex-col items-start gap-0.5 text-xs text-muted-foreground lg:contents lg:text-sm lg:text-foreground">
            <span className="tabular-nums lg:order-3 lg:flex lg:flex-col lg:px-3">
              {format.dateTime(item.startsAt, "eventCardDate")}
              <span className="hidden text-xs text-muted-foreground lg:inline">
                {format.dateTime(item.startsAt, "eventTime")}
              </span>
            </span>
            <span className="order-first mb-1 lg:order-4 lg:mb-0 lg:px-3">
              <StatusBadge status={EVENT_BADGE[item.status]} label={labels[item.status]} />
            </span>
            <span className="tabular-nums lg:order-5 lg:flex lg:flex-col lg:gap-1.5 lg:px-3">
              {detail}
              {fill !== null ? (
                <span
                  aria-hidden
                  className="hidden h-1 w-full max-w-28 overflow-hidden rounded-full bg-border lg:block"
                >
                  <span
                    className="block h-full rounded-full bg-success"
                    style={{ width: `${fill}%` }}
                  />
                </span>
              ) : null}
            </span>
          </span>
        </span>
        <ChevronRightIcon
          aria-hidden
          className="size-5 shrink-0 text-muted-foreground lg:hidden rtl:-scale-x-100"
        />
        <span aria-hidden className="hidden lg:order-6 lg:flex lg:justify-end lg:px-3">
          <span className="inline-flex h-10 items-center gap-1 rounded-full bg-muted px-4 font-bold transition-colors duration-180 ease-out-soft group-hover:bg-primary group-hover:text-primary-foreground motion-reduce:transition-none">
            {t("open")}
          </span>
        </span>
      </Link>
      {item.status === "draft" ? (
        <DeleteDraftButton
          compact
          eventId={item.id}
          action={deleteDraftAction}
          className="h-auto min-h-11 self-stretch text-muted-foreground hover:translate-y-0 hover:text-destructive max-lg:rounded-lg lg:size-11 lg:self-center"
          labels={{
            button: te("deleteDraft.named", { title: item.title }),
            title: te("deleteDraft.title"),
            text: te("deleteDraft.text"),
            confirm: te("deleteDraft.confirm"),
            pending: te("deleteDraft.pending"),
            keep: te("deleteDraft.keep"),
            done: te("deleteDraft.done"),
            unreachable: te("unreachable"),
          }}
        />
      ) : deletable ? (
        <span aria-hidden className="hidden size-11 shrink-0 lg:block" />
      ) : null}
    </li>
  );
}
