import { TZDate } from "@date-fns/tz";
import { differenceInCalendarDays, format as formatDate } from "date-fns";
import {
  ArrowLeftIcon,
  ChartColumnIcon,
  CheckIcon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  GlobeIcon,
  HandshakeIcon,
  LifeBuoyIcon,
  PencilIcon,
  ReceiptIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Stat } from "@/components/stat";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button-variants";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import { cancelledShare, overviewNextStep, registeredInLastDays } from "../../lib/overview";
import type { getEventOverview } from "../../registrants";
import { ExportDialog } from "./export-dialog";
import { OverviewDesktop } from "./overview-desktop";
import { RegistrantsMessagesProvider } from "./registrants-messages-provider";

type Props = {
  overview: NonNullable<Awaited<ReturnType<typeof getEventOverview>>>;
  locale: Locale;
  /** The event's sponsor inbox (organizer events): shown when seeking sponsors or not empty. */
  sponsorInquiries?: { seekingSponsors: boolean; total: number; unread: number } | null;
  /** The share panel (link, WhatsApp, poster QR), shown as the next step before the event. */
  sharePanel?: React.ReactNode;
  /** The paid option offered to the organizer (`OptionOffer`), at every screen size. */
  offer?: React.ReactNode;
};

type Shortcut = {
  key: string;
  icon: LucideIcon;
  title: string;
  hint: string;
  href: React.ComponentProps<typeof Link>["href"];
  /** A count badge ("2 new"). */
  badge?: string;
};

const HEADER_BUTTON = "h-11 shrink-0 px-4";

/**
 * A published (or cancelled) event's overview: the next step first (share it, check
 * people in on its day, then read the report), its key numbers and, on phones, which
 * have no sidebar, the list of the event's pages.
 */
export async function EventOverview({
  overview,
  locale,
  sponsorInquiries,
  sharePanel,
  offer,
}: Props) {
  const t = await getTranslations("eventOverview");
  const ts = await getTranslations("organizerSidebar");
  const { event, summary, duplicateScans, now, report, recent } = overview;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const params = { id: event.id };
  const nextStep =
    event.status === "draft" || event.status === "submitted" || event.status === "rejected"
      ? null
      : overviewNextStep({ ...event, status: event.status, now });
  const ended = now > event.endsAt;
  const daysLeft = differenceInCalendarDays(
    new TZDate(event.startsAt, event.timeZone),
    new TZDate(now, event.timeZone),
  );
  const dDay =
    now < event.startsAt
      ? t("stats.daysLeft", { count: Math.max(daysLeft, 0) })
      : ended
        ? t("stats.ended")
        : t("stats.ongoing");
  const today = formatDate(new TZDate(now, event.timeZone), "yyyy-MM-dd");
  const thisWeek = registeredInLastDays(report?.byDay ?? [], today);
  const share = cancelledShare(summary.confirmed, summary.cancelled);
  const registrations = summary.confirmed + summary.cancelled;
  const hasSponsorInbox =
    !!sponsorInquiries && (sponsorInquiries.seekingSponsors || sponsorInquiries.total > 0);

  const shortcuts: Shortcut[] = [
    {
      key: "registrants",
      icon: UsersIcon,
      title: ts("registrants"),
      hint: t("shortcuts.registrantsHint"),
      href: { pathname: "/organizer/events/[id]/registrants", params },
    },
    {
      key: "check-in",
      icon: ClipboardCheckIcon,
      title: ts("attendance"),
      hint: t("shortcuts.checkInHint"),
      href: { pathname: "/organizer/events/[id]/check-in", params },
    },
    {
      key: "report",
      icon: ChartColumnIcon,
      title: ts("report"),
      hint: t("shortcuts.reportHint"),
      href: { pathname: "/organizer/events/[id]/report", params },
    },
    ...(hasSponsorInbox
      ? [
          {
            key: "sponsors",
            icon: HandshakeIcon,
            title: ts("sponsors"),
            hint: t("shortcuts.sponsorsHint"),
            href: { pathname: "/organizer/events/[id]/sponsors" as const, params },
            ...(sponsorInquiries.unread > 0
              ? { badge: t("shortcuts.sponsorsNew", { count: sponsorInquiries.unread }) }
              : {}),
          },
        ]
      : []),
    {
      key: "options",
      icon: ReceiptIcon,
      title: ts("options"),
      hint: t("shortcuts.optionsHint"),
      href: { pathname: "/organizer/events/[id]/options", params },
    },
    {
      key: "support",
      icon: LifeBuoyIcon,
      title: ts("support"),
      hint: t("shortcuts.supportHint"),
      href: { pathname: "/organizer/support/new", query: { event: event.id } },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/organizer/events"
        className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
        aria-label={t("back")}
      >
        <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
      </Link>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="line-clamp-2 font-display text-h1 wrap-break-word">
            <bdi>{event.title}</bdi>
          </h1>
          <p className="text-small text-muted-foreground">
            {t("subtitle")} · {format.dateTime(event.startsAt, "eventCardDate")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 md:shrink-0 md:flex-nowrap">
          {event.status === "published" ? (
            <Link
              href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
              className={buttonVariants({
                variant: "ghost",
                className: cn("bg-card", HEADER_BUTTON),
              })}
            >
              <GlobeIcon aria-hidden />
              {t("publicPage")}
            </Link>
          ) : null}
          {registrations > 0 ? (
            <RegistrantsMessagesProvider>
              <ExportDialog
                eventId={event.id}
                query={{}}
                matching={registrations}
                triggerClassName={HEADER_BUTTON}
              />
            </RegistrantsMessagesProvider>
          ) : null}
          <Link
            href={{ pathname: "/organizer/events/[id]", params }}
            className={buttonVariants({
              variant: "secondary",
              className: cn("bg-primary text-primary-foreground", HEADER_BUTTON),
            })}
          >
            <PencilIcon aria-hidden />
            {t("edit")}
          </Link>
        </div>
      </div>

      {nextStep === "check-in" ? (
        <Link
          href={{ pathname: "/organizer/events/[id]/check-in", params }}
          data-next-step="check-in"
          className="flex min-h-20 items-center gap-3 rounded-lg bg-brand-peach p-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:p-5"
        >
          <CheckIcon aria-hidden strokeWidth={2.4} className="size-6 shrink-0" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-display text-h3 font-extrabold">{t("next.checkIn")}</span>
            <span className="text-small">{t("next.checkInHint")}</span>
          </span>
          <ChevronRightIcon aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
        </Link>
      ) : nextStep === "report" ? (
        <Link
          href={{ pathname: "/organizer/events/[id]/report", params }}
          data-next-step="report"
          className="flex min-h-20 items-center gap-3 rounded-lg bg-brand-sky p-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:p-5"
        >
          <ChartColumnIcon aria-hidden className="size-6 shrink-0" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-display text-h3 font-extrabold">{t("next.report")}</span>
            <span className="text-small">{t("next.reportHint")}</span>
          </span>
          <ChevronRightIcon aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
        </Link>
      ) : nextStep === "share" && sharePanel ? (
        <div data-next-step="share">{sharePanel}</div>
      ) : null}

      <section
        aria-label={t("subtitle")}
        className={cn("grid grid-cols-2 gap-2.5", ended ? "lg:grid-cols-3" : "lg:grid-cols-4")}
      >
        <Stat
          workspace
          label={t("stats.registered")}
          value={format.number(summary.confirmed)}
          {...(ended
            ? {}
            : {
                delta: t("stats.thisWeek", { count: thisWeek }),
                deltaClassName: "hidden lg:block",
              })}
        />
        <Stat
          workspace
          tone="lime"
          label={t("stats.dDay")}
          value={dDay}
          delta={format.dateTime(event.startsAt, "cardDate")}
        />
        <Stat
          workspace
          tone="default"
          className={cn(ended && "col-span-2 lg:col-span-1")}
          label={t("stats.cancelled")}
          value={format.number(summary.cancelled)}
          {...(share === null
            ? {}
            : {
                delta: t("stats.cancelledShare", {
                  share: format.number(share, { style: "percent", maximumFractionDigits: 1 }),
                }),
                deltaClassName: "hidden text-success lg:block",
              })}
        />
        {/* Seats left mean nothing once the event is over. */}
        {ended ? null : (
          <Stat
            workspace
            tone="default"
            label={t("stats.places")}
            value={
              summary.remaining === null ? t("stats.unlimited") : format.number(summary.remaining)
            }
            {...(event.capacity === null
              ? {
                  delta: t("stats.noCapacity"),
                  deltaClassName: "hidden text-muted-foreground lg:block",
                }
              : {
                  delta: t("stats.remaining", { capacity: format.number(event.capacity) }),
                  deltaClassName: "text-muted-foreground",
                })}
          />
        )}
      </section>
      {duplicateScans > 0 && (
        <p className="rounded-md bg-warning px-4 py-3 text-small text-warning-foreground">
          {t("duplicateScans", { count: duplicateScans })}
        </p>
      )}
      {offer}
      <OverviewDesktop
        eventId={event.id}
        timeZone={event.timeZone}
        locale={locale}
        now={now}
        days={report?.byDay ?? []}
        ages={report?.ages ?? null}
        recent={recent}
      />
      {/* Phones have no sidebar: the event's pages, as a list. */}
      <nav aria-labelledby="event-pages" className="flex flex-col gap-2.5 lg:hidden">
        <h2 id="event-pages" className="font-display text-h2">
          {t("shortcuts.title")}
        </h2>
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {shortcuts.map(({ key, icon: Icon, title, hint, href, badge }) => (
            <li key={key}>
              <Link
                href={href}
                className="flex min-h-16 items-center gap-3 rounded-lg bg-card p-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <Icon aria-hidden className="size-5 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-display text-body font-bold">{title}</span>
                  <span className="text-small text-muted-foreground">{hint}</span>
                </span>
                {badge ? (
                  <Badge data-testid={`${key}-badge`} className="shrink-0">
                    {badge}
                  </Badge>
                ) : null}
                <ChevronRightIcon aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
