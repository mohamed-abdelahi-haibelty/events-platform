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
    <div className="flex flex-col gap-2.5 lg:max-w-3xl">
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
        <ul className="flex flex-col gap-2.5">
          {items.map((item) => {
            const format = getAppFormatter({ locale, timeZone: item.timezone });
            const detail =
              item.status === "published" || item.status === "cancelled"
                ? t("registered", { count: item.registeredCount })
                : item.status === "submitted" && item.submittedAt
                  ? t("sentOn", { date: format.dateTime(item.submittedAt, "eventDayMonth") })
                  : (nextAction[item.status] ?? "");
            return (
              <li key={item.id}>
                <Link
                  href={{ pathname: "/organizer/events/[id]", params: { id: item.id } }}
                  className="flex items-center gap-3 rounded-lg bg-card p-2 pe-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {item.coverPublicId ? (
                    <CloudImage
                      family="cover"
                      publicId={item.coverPublicId}
                      alt=""
                      sizes="92px"
                      className="h-16 w-23 shrink-0 overflow-hidden rounded-sm"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className="flex h-16 w-23 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground"
                    >
                      <ImageIcon className="size-5" />
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                    <StatusBadge status={EVENT_BADGE[item.status]} label={status[item.status]} />
                    <span className="w-full truncate font-display font-extrabold">
                      {item.title}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {format.dateTime(item.startsAt, "eventCardDate")} · {detail}
                    </span>
                    {/* The team's reason: what to fix (returned) or why it went offline. */}
                    {item.moderationReason && item.status !== "published" ? (
                      <span className="line-clamp-2 text-xs font-semibold" dir="auto">
                        {/* Isolated: the reason may be in another script than the page. */}
                        {t("reason", { reason: `\u2068${item.moderationReason}\u2069` })}
                      </span>
                    ) : null}
                  </span>
                  <ChevronRightIcon aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
                </Link>
              </li>
            );
          })}
        </ul>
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
        <p className="flex items-start gap-3 rounded-md bg-brand-peach p-4 text-small font-medium">
          <ClockIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
          {t("waiting", { title: waiting.title })}
        </p>
      ) : null}

      <Link
        href="/organizer/events/new"
        className={cn(buttonVariants({ width: "full" }), "lg:w-auto lg:self-start")}
      >
        <PlusIcon aria-hidden />
        {t("create")}
      </Link>
    </div>
  );
}
