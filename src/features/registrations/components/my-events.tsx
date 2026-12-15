import { cardColorStyle } from "@/lib/cards/appearance";
import type { CardColors } from "@/lib/cards/design";
import { CalendarPlusIcon, CalendarIcon, MapPinIcon, QrCodeIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { CloudImage } from "@/components/media/cloud-image";
import { type Status, StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { CheckInStamp } from "@/components/check-in-stamp";
import { cardPath } from "@/features/cards/queries";
import type { Locale } from "@/lib/config";
import { encodeKeysetCursor, type KeysetCursor } from "@/lib/keyset-cursor";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import {
  canCancelRegistration,
  type MyEventsScope,
  nextEventCountdown,
  registrationBadge,
  attendanceOf,
} from "../lib/my-events";
import { spansSeveralDays } from "@/features/events/lib/event-when";
import { whenLabels } from "@/features/events/lib/when-labels";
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
                  "flex h-11 items-center justify-center rounded-full px-3 text-small font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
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

/** "ven. 25 déc. · 17:00", or the range of several days, and "venue · city". */
async function eventFacts({ event }: MyRegistration, locale: Locale, now: Date) {
  const t = await getTranslations("myEvents");
  const tCard = await getTranslations("eventCard");
  const when = whenLabels(
    { startsAt: event.startsAt, endsAt: event.endsAt, timezone: event.timeZone },
    {
      locale,
      now,
      ongoing: {
        untilDay: (day) => tCard("ongoingUntilDay", { day }),
        untilTime: (time) => tCard("ongoingUntilTime", { time }),
      },
    },
  );
  const place = [event.isOnline ? t("online") : event.venueName?.trim(), event.city]
    .filter(Boolean)
    .join(" · ");
  return { when, place };
}

/** The event's public page, while it has one. */
const eventHref = ({ event }: MyRegistration) =>
  event.status === "published" || event.status === "cancelled"
    ? ({ pathname: "/events/[slug]", params: { slug: event.slug } } as const)
    : null;

const TITLE_LINK =
  "underline-offset-4 hover:underline focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

function Facts({ when, place }: { when: string; place: string }) {
  return (
    <ul className="flex flex-col gap-1 text-small font-medium">
      <li className="flex items-start gap-1.5">
        <CalendarIcon aria-hidden className="mt-0.5 size-3.75 shrink-0" />
        <span className="inline-block first-letter:uppercase">{when}</span>
      </li>
      {place ? (
        <li className="flex items-start gap-1.5">
          <MapPinIcon aria-hidden className="mt-0.5 size-3.75 shrink-0" />
          <span dir="auto" className="content-text min-w-0">
            {place}
          </span>
        </li>
      ) : null}
    </ul>
  );
}

/**
 * The next confirmed event: when, where, its card one tap away and what to do at the
 * door. The page's one strong button lives here; the list below stays quiet.
 */
export async function NextEvent({
  item,
  cardColors,
  locale,
  now,
}: {
  item: MyRegistration;
  cardColors: CardColors | null;
  locale: Locale;
  now: Date;
}) {
  const t = await getTranslations("myEvents");
  const { event } = item;
  const countdown = nextEventCountdown(event.startsAt, now, event.timeZone);
  const { when, place } = await eventFacts(item, locale, now);
  const href = eventHref(item);
  return (
    <section
      aria-labelledby="next-event"
      className="flex flex-col gap-4 rounded-lg bg-brand-lime p-4.5 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:p-6"
      data-testid="next-event"
    >
      <div className="flex min-w-0 flex-col gap-2">
        {/* Under way: the date line below already says so, and until when. */}
        {countdown.kind === "days" ? (
          <p className="text-small font-bold">{t("next.days", { days: countdown.days })}</p>
        ) : null}
        <h2
          id="next-event"
          {...contentProps(event.titleLocale, "font-display text-h2 font-extrabold lg:text-tile")}
        >
          {href ? (
            <Link href={href} className={TITLE_LINK}>
              {event.title}
            </Link>
          ) : (
            event.title
          )}
        </h2>
        <Facts when={when.alone} place={place} />
      </div>
      <div className="flex flex-col gap-2 lg:w-80 lg:shrink-0">
        {/* A full page load, so the worker can answer it from the saved card offline. */}
        <a
          href={cardPath(locale, item.cardToken)}
          className={buttonVariants({ width: "full" })}
          style={cardColorStyle(cardColors)}
        >
          <QrCodeIcon aria-hidden />
          {t("actions.card")}
        </a>
        <p className="text-xs font-medium">
          {t("next.door")}{" "}
          {event.organizer ? (
            <Link
              href={{ pathname: "/organizers/[slug]", params: { slug: event.organizer.slug } }}
              className="font-bold underline underline-offset-4"
            >
              {t("next.contact", { organizer: event.organizer.name })}
            </Link>
          ) : null}
        </p>
      </div>
    </section>
  );
}

/** One registration: the event, when and where, its state, and what can be done. */
async function MyEventItem({
  item,
  scope,
  locale,
  now,
  checkedInAt,
}: {
  item: MyRegistration;
  scope: MyEventsScope;
  locale: Locale;
  now: Date;
  checkedInAt: Date | null;
}) {
  const t = await getTranslations("myEvents");
  const { event } = item;
  const { when, place } = await eventFacts(item, locale, now);
  const badge = registrationBadge({ status: item.status, eventStatus: event.status });
  const badges: Record<typeof badge, { status: Status; label: string }> = {
    confirmed: { status: "confirmed", label: t("status.confirmed") },
    cancelled: { status: "cancelled", label: t("status.cancelled") },
    event_cancelled: { status: "cancelled", label: t("status.eventCancelled") },
  };
  const past = scope === "past";
  const severalDays = spansSeveralDays({ ...event, timezone: event.timeZone });
  const attendance = attendanceOf(item.daysPresent, severalDays ? item.dayCount : 1);
  const cancellable = canCancelRegistration({
    status: item.status,
    eventStatus: event.status,
    endsAt: event.endsAt,
    now,
    daysPresent: item.daysPresent,
  });
  const registerAgain =
    badge === "cancelled" && event.status === "published" && event.startsAt > now;
  const href = eventHref(item);
  const cover = event.coverPublicId ? (
    <CloudImage
      family="cover"
      publicId={event.coverPublicId}
      alt=""
      sizes="(min-width: 1024px) 180px, 80px"
      className="size-full rounded-md"
    />
  ) : (
    <span aria-hidden className="block size-full rounded-md bg-brand-sky" />
  );
  const coverBox = "h-20 w-20 shrink-0 self-start lg:h-auto lg:min-h-32 lg:w-45 lg:self-stretch";
  const secondary = cn(
    buttonVariants({ variant: "secondary" }),
    "flex-auto bg-muted px-4 lg:flex-none lg:px-3.5 lg:text-small",
  );
  return (
    <li
      className="flex flex-col gap-3 rounded-lg bg-card p-3"
      data-testid="my-event"
      data-status={badge}
    >
      <div className="flex flex-1 gap-3 lg:gap-4">
        {href ? (
          // The title carries the same link: one stop for the keyboard and screen readers.
          <Link href={href} tabIndex={-1} aria-hidden className={coverBox}>
            {cover}
          </Link>
        ) : (
          <span className={coverBox}>{cover}</span>
        )}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 lg:py-1.5">
          <h3
            {...contentProps(
              event.titleLocale,
              "line-clamp-2 w-full font-display text-h3 font-extrabold",
            )}
          >
            {href ? (
              <Link href={href} className={TITLE_LINK}>
                {event.title}
              </Link>
            ) : (
              event.title
            )}
          </h3>
          <Facts when={when.alone} place={place} />
          <div className="flex flex-wrap items-center gap-2">
            {/* After the event, only what was recorded at the door is worth saying. */}
            {past && badge === "confirmed" ? null : <StatusBadge {...badges[badge]} />}
            {badge === "confirmed" && checkedInAt ? (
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
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {registerAgain ? (
          <Link
            href={{ pathname: "/events/[slug]/register", params: { slug: event.slug } }}
            className={secondary}
          >
            {t("actions.again")}
          </Link>
        ) : null}
        {past && event.organizer ? (
          <Link
            href={{ pathname: "/organizers/[slug]", params: { slug: event.organizer.slug } }}
            className={cn(secondary, "max-w-full min-w-0 shrink")}
          >
            <span className="truncate">
              {t("actions.organizerNext", { organizer: event.organizer.name })}
            </span>
          </Link>
        ) : null}
        {badge === "cancelled" ? null : (
          // A full page load, so the worker can answer it from the saved card offline.
          <a href={cardPath(locale, item.cardToken)} className={secondary}>
            <QrCodeIcon aria-hidden />
            {t("actions.card")}
          </a>
        )}
        {cancellable ? (
          <>
            <a href={icsHref(event.slug, locale)} className={secondary}>
              <CalendarPlusIcon aria-hidden />
              {t("actions.calendar")}
            </a>
            <CancelRegistration
              mode="sheet"
              cardToken={item.cardToken}
              eventTitle={event.title}
              eventSlug={event.slug}
              trigger={{
                label: t("actions.cancel"),
                name: t("actions.cancelFor", { title: event.title }),
                className: cn(
                  buttonVariants({ variant: "ghost" }),
                  "flex-auto px-3 underline underline-offset-4 lg:h-12 lg:flex-none lg:px-1 lg:text-small",
                ),
              }}
            />
          </>
        ) : null}
      </div>
    </li>
  );
}

const LIST = "grid grid-cols-1 gap-3 lg:grid-cols-2";

/** The registrations of one tab, one page at a time ("Show more" follows the cursor). */
export async function MyEventsList({
  items,
  cancelled,
  checkedInAt,
  scope,
  nextCursor,
  isFirstPage,
  locale,
  now,
}: {
  items: MyRegistration[];
  /** The registrations the person cancelled, listed last, on the tab's last page. */
  cancelled: MyRegistration[];
  /** When each card was scanned, by card token. */
  checkedInAt: ReadonlyMap<string, Date | null>;
  scope: MyEventsScope;
  nextCursor: KeysetCursor | null;
  isFirstPage: boolean;
  locale: Locale;
  now: Date;
}) {
  const t = await getTranslations("myEvents");
  const tab = scope === "past" ? { tab: "past" } : {};
  const row = (item: MyRegistration) => (
    <MyEventItem
      key={item.registrationId}
      item={item}
      scope={scope}
      locale={locale}
      now={now}
      checkedInAt={checkedInAt.get(item.cardToken) ?? null}
    />
  );
  return (
    <div className="flex flex-col gap-3">
      {items.length ? (
        <ul className={LIST} data-testid="my-events">
          {items.map(row)}
        </ul>
      ) : null}
      <div className="flex flex-wrap justify-center gap-2 empty:hidden">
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
      {cancelled.length && !nextCursor ? (
        <section aria-labelledby="cancelled-registrations" className="mt-2 flex flex-col gap-3">
          <h2 id="cancelled-registrations" className="font-display text-h3">
            {t("cancelledTitle")}
          </h2>
          <ul className={LIST}>{cancelled.map(row)}</ul>
        </section>
      ) : null}
    </div>
  );
}
