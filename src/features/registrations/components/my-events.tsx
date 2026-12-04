import { cardColorStyle } from "@/lib/cards/appearance";
import type { CardColors } from "@/lib/cards/design";
import { CalendarPlusIcon, Clock3Icon, QrCodeIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { CloudImage } from "@/components/media/cloud-image";
import { type Status, StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { CheckInStamp } from "@/components/check-in-stamp";
import { cardPath } from "@/features/cards/queries";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { encodeKeysetCursor, type KeysetCursor } from "@/lib/keyset-cursor";
import { Link } from "@/lib/i18n/navigation";
import { hasOption } from "@/features/options/lib/has-option";
import { cn } from "@/lib/utils";

import {
  canCancelRegistration,
  type MyEventsScope,
  nextEventCountdown,
  registrationBadge,
  attendanceOf,
  showsAttendance,
} from "../lib/my-events";
import { contentProps } from "@/lib/i18n/content-language";
import type { MyRegistration } from "../my-events";
import { CancelRegistration } from "./cancel-registration";

const icsHref = (slug: string, locale: Locale) =>
  `/api/events/${encodeURIComponent(slug)}/ics?locale=${locale}`;

/** Upcoming / Past, as links (each tab is its own address, so it works without JavaScript). */
export async function MyEventsTabs({
  scope,
  counts,
}: {
  scope: MyEventsScope;
  counts: Record<MyEventsScope, number>;
}) {
  const t = await getTranslations("myEvents.tabs");
  const tabs = [
    { scope: "upcoming", label: t("upcoming", { count: String(counts.upcoming) }) },
    { scope: "past", label: t("past", { count: String(counts.past) }) },
  ] as const;
  return (
    <nav aria-label={t("label")}>
      <ul className="grid grid-cols-2 gap-1 rounded-full bg-card p-1 lg:inline-grid lg:min-w-96">
        {tabs.map((tab) => {
          const current = tab.scope === scope;
          return (
            <li key={tab.scope}>
              <Link
                href={
                  tab.scope === "past"
                    ? { pathname: "/registrations", query: { tab: "past" } }
                    : "/registrations"
                }
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-10.5 items-center justify-center rounded-full px-3 text-small font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  current ? "bg-foreground text-background" : "text-muted-foreground",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The next confirmed event, highlighted, with the card one tap away. */
export async function NextEvent({
  item,
  locale,
  now,
}: {
  item: MyRegistration;
  locale: Locale;
  now: Date;
}) {
  const t = await getTranslations("myEvents");
  const countdown = nextEventCountdown(item.event.startsAt, now, item.event.timeZone);
  return (
    <section
      aria-labelledby="next-event"
      className="flex flex-col items-stretch gap-3 rounded-lg bg-brand-lime p-4.5 sm:flex-row sm:items-center sm:gap-4 lg:px-5 lg:py-4"
      data-testid="next-event"
    >
      <div className="min-w-0 flex-1">
        <p className="text-caption font-bold tracking-wide uppercase lg:text-small lg:font-semibold lg:tracking-normal lg:normal-case">
          {t("next.label")}
        </p>
        {/* From `lg`, the title and the countdown share one line (one line on the mockup). */}
        <h2
          id="next-event"
          className="font-display text-h3 font-extrabold lg:flex lg:gap-x-2 lg:text-tile"
        >
          <span {...contentProps(item.event.titleLocale, "hidden min-w-0 truncate lg:inline")}>
            {item.event.title}
          </span>
          <span aria-hidden className="hidden lg:inline">
            ·
          </span>
          <span className="lg:shrink-0">
            {countdown.kind === "ongoing"
              ? t("next.ongoing")
              : t("next.days", { days: countdown.days })}
          </span>
        </h2>
        <p {...contentProps(item.event.titleLocale, "truncate text-small font-semibold lg:hidden")}>
          {item.event.title}
        </p>
      </div>
      {/* On desktop, every registration below carries its own card button. */}
      <a
        href={cardPath(locale, item.cardToken)}
        className={buttonVariants({ size: "md", className: "sm:shrink-0 lg:hidden" })}
      >
        <QrCodeIcon aria-hidden />
        {t("actions.card")}
      </a>
      <Clock3Icon aria-hidden className="hidden size-7 shrink-0 lg:block" />
    </section>
  );
}

/** One registration: the event, its date and city, the statuses, and what can be done. */
async function MyEventItem({
  item,
  locale,
  now,
  checkedInAt,
  cardColors,
}: {
  item: MyRegistration;
  locale: Locale;
  now: Date;
  checkedInAt: Date | null;
  cardColors: CardColors | null;
}) {
  const t = await getTranslations("myEvents");
  const { event } = item;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const date = format.dateTime(event.startsAt, "eventCardDate");
  const badge = registrationBadge({ status: item.status, eventStatus: event.status });
  const badges: Record<typeof badge, { status: Status; label: string }> = {
    confirmed: {
      status: "confirmed",
      label: hasOption(event, "qr_scan") ? t("status.confirmedQr") : t("status.confirmed"),
    },
    cancelled: { status: "cancelled", label: t("status.cancelled") },
    event_cancelled: { status: "cancelled", label: t("status.eventCancelled") },
  };
  const active = badge === "confirmed";
  const attendance = attendanceOf(item.daysPresent, item.dayCount);
  const cancellable = canCancelRegistration({
    status: item.status,
    eventStatus: event.status,
    endsAt: event.endsAt,
    now,
    daysPresent: item.daysPresent,
  });
  return (
    <li
      className="flex flex-col gap-3 rounded-lg bg-card p-4 lg:relative lg:grid lg:grid-cols-[minmax(0,11.25rem)_minmax(min-content,1fr)] lg:content-start lg:gap-x-4.5 lg:gap-y-2.5 lg:p-2.5"
      data-testid="my-event"
      data-status={badge}
    >
      {/* From `lg`: the cover (up to 180 px) on the start side, the details and the actions
          beside it. The details column is never narrower than its row of buttons; the
          cover gives way first, so the buttons stay on one row in every language. */}
      <div className="flex gap-3 lg:contents">
        {event.coverPublicId ? (
          <CloudImage
            family="cover"
            publicId={event.coverPublicId}
            alt=""
            sizes="(min-width: 1024px) 180px, 64px"
            className="aspect-square size-16 shrink-0 rounded-md lg:row-span-2 lg:aspect-auto lg:h-32.5 lg:w-full"
          />
        ) : (
          <span
            aria-hidden
            className="size-16 shrink-0 rounded-md bg-brand-sky lg:row-span-2 lg:h-32.5 lg:w-full"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1 lg:pe-12 lg:pt-2.5">
          <h3
            {...contentProps(
              event.titleLocale,
              "w-full truncate font-bold lg:w-0 lg:min-w-full lg:font-display lg:text-lead lg:font-extrabold",
            )}
          >
            {event.title}
          </h3>
          <p className="text-small text-muted-foreground">
            {event.city ? t("dateCity", { date, city: event.city }) : date}
          </p>
          <div className="flex flex-wrap items-center gap-2 lg:order-first lg:mb-1">
            <StatusBadge {...badges[badge]} />
            {active && checkedInAt ? (
              <CheckInStamp at={checkedInAt} timeZone={event.timeZone} />
            ) : null}
            {attendance.kind === "present" && !checkedInAt ? (
              <StatusBadge status="present" label={t("attendance.present")} />
            ) : attendance.kind === "days" ? (
              <StatusBadge
                status="present"
                label={t("attendance.days", {
                  count: String(attendance.count),
                  total: String(attendance.total),
                })}
              />
            ) : active && !checkedInAt && showsAttendance(event.startsAt, now) ? (
              // Attendance is recorded at the door (check-ins); until then it is unknown.
              <span className="text-small text-muted-foreground">
                {t("attendance.label")} <span aria-hidden>—</span>
                <span className="sr-only">{t("attendance.unknown")}</span>
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:col-start-2 lg:flex-nowrap lg:self-end lg:pb-1.5">
        {/* A full page load, so the worker can answer it from the saved card offline. */}
        <a
          href={cardPath(locale, item.cardToken)}
          className={buttonVariants({
            size: "md",
            // The design's 14/700 label on desktop (the ink variant's display type wins below).
            className: "col-span-2 sm:col-span-1 lg:px-4 lg:font-sans lg:text-sm lg:font-bold",
          })}
          style={cardColorStyle(cardColors)}
        >
          <QrCodeIcon aria-hidden />
          {t("actions.card")}
        </a>
        {active && cancellable ? (
          <a
            href={icsHref(event.slug, locale)}
            // From `lg`, an icon button in the card's top end corner, so the card and
            // cancel buttons share one row beside the cover.
            className={buttonVariants({
              variant: "secondary",
              size: "md",
              className: "lg:absolute lg:end-2.5 lg:top-2.5 lg:size-11 lg:px-0",
            })}
          >
            <CalendarPlusIcon aria-hidden />
            <span className="sr-only sm:not-sr-only lg:sr-only">{t("actions.calendar")}</span>
          </a>
        ) : null}
        {cancellable ? (
          <CancelRegistration
            mode="sheet"
            cardToken={item.cardToken}
            eventTitle={event.title}
            eventSlug={event.slug}
            trigger={{
              label: t("actions.cancel"),
              name: t("actions.cancelFor", { title: event.title }),
              className: buttonVariants({
                variant: "ghost",
                size: "md",
                className: "lg:bg-muted lg:px-4 lg:font-bold",
              }),
            }}
          />
        ) : null}
      </div>
    </li>
  );
}

/** The registrations of one tab, one page at a time ("Show more" follows the cursor). */
export async function MyEventsList({
  items,
  cardDetails,
  scope,
  nextCursor,
  isFirstPage,
  locale,
  now,
}: {
  items: MyRegistration[];
  cardDetails: ReadonlyMap<string, { checkedInAt: Date | null; cardColors: CardColors | null }>;
  scope: MyEventsScope;
  nextCursor: KeysetCursor | null;
  isFirstPage: boolean;
  locale: Locale;
  now: Date;
}) {
  const t = await getTranslations("myEvents");
  const tab = scope === "past" ? { tab: "past" } : {};
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2" data-testid="my-events">
        {items.map((item) => (
          <MyEventItem
            key={item.registrationId}
            item={item}
            locale={locale}
            now={now}
            checkedInAt={cardDetails.get(item.cardToken)?.checkedInAt ?? null}
            cardColors={cardDetails.get(item.cardToken)?.cardColors ?? null}
          />
        ))}
      </ul>
      <div className="flex flex-wrap justify-center gap-2">
        {isFirstPage ? null : (
          <Link
            href={{ pathname: "/registrations", query: tab }}
            className={buttonVariants({ variant: "ghost", size: "md" })}
          >
            {t("first")}
          </Link>
        )}
        {nextCursor ? (
          <Link
            href={{
              pathname: "/registrations",
              query: { ...tab, cursor: encodeKeysetCursor(nextCursor) },
            }}
            className={buttonVariants({ variant: "secondary", size: "md" })}
          >
            {t("more")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
