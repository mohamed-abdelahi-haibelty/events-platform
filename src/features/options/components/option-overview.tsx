import { CheckIcon, ChevronRightIcon, ClockIcon, ImageIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { CloudImage } from "@/components/media/cloud-image";
import { StatusBadge, type Status } from "@/components/status-badge";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { PAID_OPTIONS, type PaidOption } from "../lib/status";
import type { OptionOverviewEvent } from "../queries";
import { OptionArt } from "./option-art";
import { OptionCancelButton } from "./option-cancel-button";
import { OptionRequestButton } from "./option-request-button";
import { getRequestLabels } from "./options-view";

const FOCUS = "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** Event, then one column per option; one under the other below `lg`. */
const GRID =
  "lg:grid lg:grid-cols-[minmax(0,1fr)_11.5rem_11.5rem] lg:gap-x-4 xl:grid-cols-[minmax(0,1fr)_14rem_14rem]";

/** What each option is, said once above the list. */
export async function OptionsExplained() {
  const t = await getTranslations("myOptions");
  const entries = [
    { option: "qr_scan", name: t("names.qrScan"), text: t("about.qrScan"), tone: "bg-brand-sky" },
    {
      option: "custom_card",
      name: t("names.customCard"),
      text: t("about.customCard"),
      tone: "bg-brand-peach",
    },
  ] as const;
  return (
    <ul className="grid gap-2.5 sm:grid-cols-2 lg:gap-3">
      {entries.map(({ option, name, text, tone }) => (
        <li
          key={option}
          className={cn("flex items-center justify-between gap-4 rounded-lg p-4 xl:px-5", tone)}
        >
          <div className="flex min-w-0 flex-col gap-1">
            <b className="font-display text-h3 font-extrabold">{name}</b>
            <p className="max-w-prose text-small text-pretty">{text}</p>
          </div>
          <OptionArt option={option} className="hidden xl:block" />
        </li>
      ))}
    </ul>
  );
}

/**
 * The organizer's events in columns: for each option one thing only, its state or the
 * button that asks for it, so a glance down a column says which events have it.
 */
export async function OptionOverviewList({
  events,
  locale,
  phoneKnown,
  past = false,
  statuses,
}: {
  events: readonly OptionOverviewEvent[];
  locale: Locale;
  phoneKnown: boolean;
  past?: boolean;
  /** The badge of an event that is not published yet, or no longer. */
  statuses: Record<string, { badge: Status; label: string }>;
}) {
  const t = await getTranslations("myOptions");
  return (
    <div className="rounded-lg bg-card px-4 lg:px-5">
      {/* Each cell names its own option for assistive technology and on phones. */}
      <div
        aria-hidden
        className={cn("hidden border-b py-3 text-xs font-bold text-muted-foreground", GRID)}
      >
        <span>{t("columns.event")}</span>
        <span>{t("names.qrScan")}</span>
        <span>{t("names.customCard")}</span>
      </div>
      <ul className="divide-y divide-border">
        {events.map((event) => (
          <OverviewRow
            key={event.id}
            event={event}
            locale={locale}
            phoneKnown={phoneKnown}
            past={past}
            status={event.status === "published" ? undefined : statuses[event.status]}
          />
        ))}
      </ul>
    </div>
  );
}

async function OverviewRow({
  event,
  locale,
  phoneKnown,
  past,
  status,
}: {
  event: OptionOverviewEvent;
  locale: Locale;
  phoneKnown: boolean;
  past: boolean;
  status: { badge: Status; label: string } | undefined;
}) {
  const t = await getTranslations("myOptions");
  const format = getAppFormatter({ locale, timeZone: event.timezone });
  const open = !past && event.status !== "cancelled";
  const both = open && PAID_OPTIONS.every((option) => event.stages[option] === "available");
  const thumb = "h-12 w-18 shrink-0 overflow-hidden rounded-xs";
  return (
    <li data-testid="option-event" className={cn("flex flex-col gap-3 py-4 lg:items-center", GRID)}>
      <div className="flex min-w-0 flex-col items-start">
        <Link
          href={{ pathname: "/organizer/events/[id]/options", params: { id: event.id } }}
          className={cn("group flex w-full min-w-0 items-center gap-3 rounded-sm", FOCUS)}
        >
          {event.coverPublicId ? (
            <CloudImage
              family="cover"
              publicId={event.coverPublicId}
              alt=""
              sizes="72px"
              className={thumb}
            />
          ) : (
            <span
              aria-hidden
              className={cn(
                thumb,
                "flex items-center justify-center bg-muted text-muted-foreground",
              )}
            >
              <ImageIcon className="size-4.5" />
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
            <b
              dir="auto"
              className="line-clamp-2 font-display font-extrabold underline-offset-4 group-hover:underline"
            >
              {event.title}
            </b>
            <span className="text-xs text-muted-foreground tabular-nums">
              {format.dateTime(event.startsAt, "eventCardDate")} ·{" "}
              {t("registered", { count: event.registeredCount })}
            </span>
            {status ? (
              <StatusBadge status={status.badge} label={status.label} className="mt-1" />
            ) : null}
          </span>
          <ChevronRightIcon
            aria-hidden
            className="size-5 shrink-0 text-muted-foreground rtl:-scale-x-100"
          />
        </Link>
        {both ? (
          <OptionRequestButton
            eventId={event.id}
            options={PAID_OPTIONS}
            phoneKnown={phoneKnown}
            labels={{ ...(await getRequestLabels()), cta: t("addBoth") }}
            name={t("addBothTo", { event: event.title })}
            look="link"
            className="lg:ms-21"
            testId="request-both"
          />
        ) : null}
      </div>
      {PAID_OPTIONS.map((option) => (
        <OptionCell
          key={option}
          event={event}
          option={option}
          open={open}
          past={past}
          phoneKnown={phoneKnown}
        />
      ))}
    </li>
  );
}

/** One option of one event: on, requested, or the button that asks for it. */
async function OptionCell({
  event,
  option,
  open,
  past,
  phoneKnown,
}: {
  event: OptionOverviewEvent;
  option: PaidOption;
  open: boolean;
  past: boolean;
  phoneKnown: boolean;
}) {
  const t = await getTranslations("myOptions");
  const to = await getTranslations("options");
  const qr = option === "qr_scan";
  const name = qr ? t("names.qrScan") : t("names.customCard");
  const stage = event.stages[option];
  const requestId = event.pendingRequests[option];
  return (
    <div
      data-testid={`cell-${option}`}
      className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-x-3 lg:block"
    >
      <span className="flex min-h-11 items-center text-small font-semibold lg:sr-only">{name}</span>
      <div className="flex min-h-11 min-w-0 flex-col items-start justify-center">
        {stage === "active" ? (
          <>
            <span
              data-stage="active"
              className="inline-flex items-center gap-1.5 text-sm font-bold max-lg:min-h-11"
            >
              <span
                aria-hidden
                className="flex size-5 items-center justify-center rounded-full bg-brand-green text-white"
              >
                <CheckIcon className="size-3.5" strokeWidth={3} />
              </span>
              {t("states.on")}
            </span>
            {open ? (
              <Link
                href={
                  qr
                    ? { pathname: "/organizer/events/[id]/scan-agents", params: { id: event.id } }
                    : { pathname: "/organizer/events/[id]/card", params: { id: event.id } }
                }
                className={cn(
                  "inline-flex min-h-11 items-center rounded-sm text-small font-semibold underline underline-offset-4 lg:min-h-8",
                  FOCUS,
                )}
              >
                {qr ? to("active.agents") : to("active.design")}
              </Link>
            ) : null}
          </>
        ) : stage === "pending" ? (
          <>
            <span
              data-stage="pending"
              className="inline-flex items-center gap-1.5 text-sm font-bold max-lg:min-h-11"
            >
              <ClockIcon aria-hidden className="size-5 text-warning" />
              {t("states.requested")}
            </span>
            <span className="text-xs text-pretty text-muted-foreground">
              {t("states.requestedHint")}
            </span>
            {requestId ? (
              <OptionCancelButton
                eventId={event.id}
                requestId={requestId}
                labels={{ cancel: to("pending.cancel"), cancelling: to("pending.cancelling") }}
                name={t("cancelFor", { option: name, event: event.title })}
              />
            ) : null}
          </>
        ) : open ? (
          <OptionRequestButton
            eventId={event.id}
            options={[option]}
            phoneKnown={phoneKnown}
            labels={{ ...(await getRequestLabels()), cta: t("add") }}
            name={t("addTo", { option: name, event: event.title })}
            status={t("states.off")}
            look="quiet"
            className="w-full"
            testId={`request-${option}`}
          />
        ) : (
          <span data-stage="available" className="text-small text-muted-foreground">
            {past ? t("states.unused") : t("states.unavailable")}
          </span>
        )}
      </div>
    </div>
  );
}
