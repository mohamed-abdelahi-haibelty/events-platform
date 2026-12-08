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

import { OWN_EVENT_FILTERS, type OwnEvent, type OwnEventFilter } from "../../owner-queries";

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
  counts: Partial<Record<OwnEventFilter, number>>;
  filter: OwnEventFilter;
  next: KeysetCursor | null;
  locale: Locale;
};

/** Desktop table columns (mockup: 38/16/16/18/12 %, the cover inside the first). */
const ROW_GRID = "lg:grid lg:grid-cols-[--spacing(21)_28fr_16fr_16fr_18fr_12fr] lg:items-center";

/** The organizer's events: status, date, registrations or the next thing to do. */
export async function OwnEventList({ items, counts, filter, next, locale }: Props) {
  const t = await getTranslations("organizerEvents");
  const status = await eventStatusLabels();
  const filters: Record<OwnEventFilter, string> = {
    all: t("filterLabels.all"),
    published: t("filterLabels.published"),
    submitted: t("filterLabels.submitted"),
    draft: t("filterLabels.draft"),
    rejected: t("filterLabels.rejected"),
    cancelled: t("filterLabels.cancelled"),
  };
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
      <nav aria-label={t("filters")} className="-mx-3 [scrollbar-width:none] overflow-x-auto px-3">
        <ul className="flex gap-2">
          {OWN_EVENT_FILTERS.map((entry) => (
            <li key={entry}>
              <Link
                href={{
                  pathname: "/organizer/events",
                  query: entry === "all" ? {} : { status: entry },
                }}
                aria-current={entry === filter ? "page" : undefined}
                className={cn(
                  chip,
                  entry === filter ? "bg-primary text-primary-foreground" : "bg-card",
                )}
              >
                {t("filter", { label: filters[entry], count: counts[entry] ?? 0 })}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {items.length === 0 ? (
        <EmptyState
          message={filter === "all" ? t("empty") : t("emptyFilter")}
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
            query: {
              ...(filter === "all" ? {} : { status: filter }),
              cursor: encodeKeysetCursor(next),
            },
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
