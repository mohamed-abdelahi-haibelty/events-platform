import { TZDate } from "@date-fns/tz";
import { differenceInCalendarDays, format as formatDate } from "date-fns";
import {
  ArrowLeftIcon,
  ChartColumnIcon,
  ChevronRightIcon,
  GlobeIcon,
  HandshakeIcon,
  LifeBuoyIcon,
  ListChecksIcon,
  PencilIcon,
  ScanLineIcon,
  Share2Icon,
  SparklesIcon,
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

import { cancelledShare, registeredInLastDays } from "../../lib/overview";
import type { getEventOverview } from "../../registrants";
import { OverviewDesktop } from "./overview-desktop";

type Props = {
  overview: NonNullable<Awaited<ReturnType<typeof getEventOverview>>>;
  locale: Locale;
  /** The event's sponsor inbox (organizer events): shown when seeking sponsors or not empty. */
  sponsorInquiries?: { seekingSponsors: boolean; total: number; unread: number } | null;
};

type Shortcut = {
  key: string;
  icon: LucideIcon;
  title: string;
  hint: string;
  href: React.ComponentProps<typeof Link>["href"];
  tone: "sky" | "peach" | "default";
  /** A count badge ("2 new"). */
  badge?: string;
  /** On desktop the action tiles or the sidebar already lead there. */
  desktopHidden?: boolean;
};

/** The event's dashboard: key numbers, then shortcuts to what an organizer does next. */
export async function EventOverview({ overview, locale, sponsorInquiries }: Props) {
  const t = await getTranslations("eventOverview");
  const { event, summary, duplicateScans, now, report, recent } = overview;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const editor = { pathname: "/organizer/events/[id]" as const, params: { id: event.id } };
  const daysLeft = differenceInCalendarDays(
    new TZDate(event.startsAt, event.timeZone),
    new TZDate(now, event.timeZone),
  );
  const dDay =
    now < event.startsAt
      ? t("stats.daysLeft", { count: Math.max(daysLeft, 0) })
      : now <= event.endsAt
        ? t("stats.ongoing")
        : t("stats.ended");
  const today = formatDate(new TZDate(now, event.timeZone), "yyyy-MM-dd");
  const thisWeek = registeredInLastDays(report?.byDay ?? [], today);
  const share = cancelledShare(summary.confirmed, summary.cancelled);

  const shortcuts: Shortcut[] = [
    {
      key: "registrants",
      icon: UsersIcon,
      title: t("shortcuts.registrants"),
      hint: t("shortcuts.registrantsHint"),
      href: { pathname: "/organizer/events/[id]/registrants", params: { id: event.id } },
      tone: "sky",
      desktopHidden: true,
    },
    {
      key: "report",
      icon: ChartColumnIcon,
      title: t("shortcuts.report"),
      hint: t("shortcuts.reportHint"),
      href: { pathname: "/organizer/events/[id]/report", params: { id: event.id } },
      tone: "default",
    },
    {
      key: "questions",
      icon: ListChecksIcon,
      title: t("shortcuts.questions"),
      hint: t("shortcuts.questionsHint"),
      href: { ...editor, query: { step: "questions" } },
      tone: "peach",
    },
    ...(event.status === "published"
      ? [
          {
            key: "share",
            icon: Share2Icon,
            title: t("shortcuts.share"),
            hint: t("shortcuts.shareHint"),
            href: editor,
            tone: "default" as const,
          },
        ]
      : []),
    ...(sponsorInquiries && (sponsorInquiries.seekingSponsors || sponsorInquiries.total > 0)
      ? [
          {
            key: "sponsors",
            icon: HandshakeIcon,
            title: t("shortcuts.sponsors"),
            hint: t("shortcuts.sponsorsHint"),
            href: {
              pathname: "/organizer/events/[id]/sponsors" as const,
              params: { id: event.id },
            },
            tone: "default" as const,
            ...(sponsorInquiries.unread > 0
              ? {
                  badge: t("shortcuts.sponsorsNew", {
                    count: sponsorInquiries.unread,
                  }),
                }
              : {}),
          },
        ]
      : []),
    {
      key: "options",
      icon: SparklesIcon,
      title: t("shortcuts.options"),
      hint: t("shortcuts.optionsHint"),
      href: { pathname: "/organizer/events/[id]/options", params: { id: event.id } },
      tone: "default",
      desktopHidden: true,
    },
    {
      key: "check-in",
      icon: ScanLineIcon,
      title: t("shortcuts.checkIn"),
      hint: t("shortcuts.checkInHint"),
      href: { pathname: "/organizer/events/[id]/check-in", params: { id: event.id } },
      tone: "default",
      desktopHidden: true,
    },
    {
      key: "support",
      icon: LifeBuoyIcon,
      title: t("shortcuts.support"),
      hint: t("shortcuts.supportHint"),
      href: { pathname: "/organizer/support/new", query: { event: event.id } },
      tone: "default",
      desktopHidden: true,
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
          <h1 className="font-display text-h1 wrap-break-word">
            <bdi>{event.title}</bdi>
          </h1>
          <p className="text-small text-muted-foreground">
            {t("subtitle")} · {format.dateTime(event.startsAt, "eventCardDate")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {event.status === "published" ? (
            <Link
              href={{ pathname: "/events/[slug]", params: { slug: event.slug } }}
              className={buttonVariants({
                variant: "ghost",
                className: "bg-card lg:bg-card lg:font-bold",
              })}
            >
              <GlobeIcon aria-hidden />
              {t("publicPage")}
            </Link>
          ) : null}
          <Link
            href={editor}
            className={buttonVariants({
              variant: "secondary",
              className:
                "bg-primary text-primary-foreground lg:h-11 lg:bg-primary lg:px-4 lg:text-primary-foreground",
            })}
          >
            <PencilIcon aria-hidden />
            {t("edit")}
          </Link>
        </div>
      </div>
      <section aria-label={t("subtitle")} className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Stat
          workspace
          label={t("stats.registered")}
          value={format.number(summary.confirmed)}
          delta={t("stats.thisWeek", { count: thisWeek })}
          deltaClassName="hidden lg:block"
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
      </section>
      {duplicateScans > 0 && (
        <p className="rounded-md bg-warning px-4 py-3 text-small text-warning-foreground">
          {t("duplicateScans", { count: duplicateScans })}
        </p>
      )}
      <OverviewDesktop
        eventId={event.id}
        timeZone={event.timeZone}
        locale={locale}
        now={now}
        days={report?.byDay ?? []}
        ages={report?.ages ?? null}
        qrEnabled={event.qrEnabled}
        recent={recent}
      />
      <section aria-labelledby="shortcuts" className="flex flex-col gap-2.5">
        <h2 id="shortcuts" className="font-display text-h2">
          {t("shortcuts.title")}
        </h2>
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {shortcuts.map(({ key, icon: Icon, title, hint, href, tone, badge, desktopHidden }) => {
            const body = (
              <>
                <Icon aria-hidden className="size-5 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-display text-h3 font-extrabold">{title}</span>
                  <span className="text-small">{hint}</span>
                </span>
                {badge ? (
                  <Badge data-testid={`${key}-badge`} className="shrink-0">
                    {badge}
                  </Badge>
                ) : null}
              </>
            );
            const tile = cn(
              "flex min-h-20 items-center gap-3 rounded-lg p-4",
              tone === "sky" ? "bg-brand-sky" : tone === "peach" ? "bg-brand-peach" : "bg-card",
            );
            return (
              <li key={key} className={cn(desktopHidden && "lg:hidden")}>
                <Link
                  href={href}
                  className={cn(
                    tile,
                    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  )}
                >
                  {body}
                  <ChevronRightIcon aria-hidden className="size-5 shrink-0 rtl:-scale-x-100" />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
