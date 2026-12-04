import {
  CameraIcon,
  CheckIcon,
  DownloadIcon,
  LifeBuoyIcon,
  QrCodeIcon,
  type LucideIcon,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { buttonVariants } from "@/components/ui/button-variants";
import { initialsOf } from "@/features/profile/lib/initials";
import type { AgeBreakdown } from "@/features/reports/lib/breakdown";
import type { DayCount } from "@/features/reports/lib/registrations";
import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { getAgeBandLabels } from "@/features/reports/labels";
import { cn } from "@/lib/utils";

import { chartDays } from "../../lib/overview";

/*
 * The event dashboard's desktop sections (organizer mockup at 1440): the day chart and
 * the age bars, four action tiles, the latest registrations and the QR option offer.
 * Phones keep the shortcut list; these sections render only from `lg` up.
 */

type Format = ReturnType<typeof getAppFormatter>;
type Href = React.ComponentProps<typeof Link>["href"];

const TILE = "rounded-lg bg-card";
/** The chart's tallest column, as a share of its area (the rest holds the two labels). */
const COLUMN_AREA = 72;

/** Registrations per day: one labelled column per day, the latest one in brand green. */
function DayChart({ days, format }: { days: readonly DayCount[]; format: Format }) {
  const max = Math.max(1, ...days.map((day) => day.count));
  return (
    <ol className="flex h-47.5 items-end gap-2.5" dir="ltr">
      {days.map((day, index) => (
        <li key={day.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
          <span className="text-caption font-bold tabular-nums">{format.number(day.count)}</span>
          <span
            aria-hidden
            className={cn(
              "min-h-1 w-full max-w-10 rounded-t-[8px] rounded-b-[3px]",
              index === days.length - 1 ? "bg-brand-green" : "bg-chart-bar",
            )}
            style={{ height: `${(day.count / max) * COLUMN_AREA}%` }}
          />
          <span className="text-caption whitespace-nowrap text-muted-foreground">
            {/* A calendar day: formatted at noon UTC so no time zone moves it. */}
            {format.dateTime(new Date(`${day.date}T12:00:00Z`), {
              day: "numeric",
              month: "short",
              timeZone: "UTC",
            })}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Shared ages by band (non-empty bands), as a share of those who shared it. */
async function AgeBars({
  ages,
  locale,
  format,
}: {
  ages: AgeBreakdown;
  locale: Locale;
  format: Format;
}) {
  const labels = await getAgeBandLabels(locale);
  const total = ages.bands.reduce((sum, band) => sum + band.count, 0);
  const shown = ages.bands.filter((band) => band.count > 0);
  return (
    <ul className="flex flex-col gap-2.5">
      {shown.map((band) => {
        const share = band.count / total;
        return (
          <li key={band.band} className="flex items-center gap-2.5 text-xs">
            <span className="w-21 shrink-0 font-semibold">{labels[band.band]}</span>
            <span aria-hidden className="h-3.5 flex-1 overflow-hidden rounded-full bg-muted">
              <span
                className="block h-full rounded-full bg-brand-green"
                style={{ width: `${share * 100}%` }}
              />
            </span>
            <span className="w-9 shrink-0 text-end font-bold tabular-nums">
              {format.number(share, { style: "percent", maximumFractionDigits: 0 })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

type Action = {
  key: string;
  icon: LucideIcon;
  title: string;
  hint: string;
  href: Href;
  tone: "sky" | "peach" | "default";
};

const AVATAR_TONES = ["bg-brand-lime", "bg-brand-peach", "bg-brand-sky"] as const;

type Props = {
  eventId: string;
  timeZone: string;
  locale: Locale;
  now: Date;
  days: readonly DayCount[];
  ages: AgeBreakdown | null;
  qrEnabled: boolean;
  recent: {
    id: string;
    firstName: string;
    lastName: string;
    phone: string | null;
    createdAt: Date;
  }[];
};

export async function OverviewDesktop({
  eventId,
  timeZone,
  locale,
  now,
  days,
  ages,
  qrEnabled,
  recent,
}: Props) {
  const t = await getTranslations("eventOverview");
  const format = getAppFormatter({ locale, timeZone });
  const params = { id: eventId };
  const shownDays = chartDays(days);
  const showAges = ages !== null && ages.bands.some((band) => band.count > 0);
  const actions: Action[] = [
    {
      key: "export",
      icon: DownloadIcon,
      title: t("actions.export"),
      hint: t("actions.exportHint"),
      href: { pathname: "/organizer/events/[id]/registrants", params },
      tone: "sky",
    },
    {
      key: "check-in",
      icon: CheckIcon,
      title: t("actions.checkIn"),
      hint: t("actions.checkInHint"),
      href: { pathname: "/organizer/events/[id]/check-in", params },
      tone: "peach",
    },
    {
      key: "scan-agents",
      icon: CameraIcon,
      title: t("actions.scanAgents"),
      hint: qrEnabled ? t("actions.scanAgentsActiveHint") : t("actions.scanAgentsHint"),
      // Scan agents need the QR option: until it is active the tile leads to the options.
      href: qrEnabled
        ? { pathname: "/organizer/events/[id]/scan-agents", params }
        : { pathname: "/organizer/events/[id]/options", params },
      tone: "default",
    },
    {
      key: "support",
      icon: LifeBuoyIcon,
      title: t("actions.support"),
      hint: t("actions.supportHint"),
      href: { pathname: "/organizer/support/new", query: { event: eventId } },
      tone: "default",
    },
  ];

  return (
    <div className="hidden flex-col gap-3 lg:flex" data-testid="overview-desktop">
      <div className={cn("grid gap-3", showAges && "grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")}>
        <section aria-labelledby="by-day" className={cn(TILE, "flex flex-col gap-3 p-5")}>
          <h2 id="by-day" className="font-display text-h2 lg:text-[18px]">
            {t("byDay")}
          </h2>
          {shownDays.length > 0 ? (
            <DayChart days={shownDays} format={format} />
          ) : (
            <p className="text-small text-muted-foreground">{t("noRegistrations")}</p>
          )}
        </section>
        {showAges ? (
          <section aria-labelledby="by-age" className={cn(TILE, "flex flex-col gap-2.5 p-5")}>
            <h2 id="by-age" className="font-display text-h2 lg:text-[18px]">
              {t("byAge")}
            </h2>
            <AgeBars ages={ages} locale={locale} format={format} />
          </section>
        ) : null}
      </div>

      <ul className="grid grid-cols-4 gap-3">
        {actions.map(({ key, icon: Icon, title, hint, href, tone }) => (
          <li key={key}>
            <Link
              href={href}
              className={cn(
                "flex h-full flex-col gap-1.5 rounded-lg p-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                tone === "sky" ? "bg-brand-sky" : tone === "peach" ? "bg-brand-peach" : "bg-card",
              )}
            >
              <Icon aria-hidden strokeWidth={2.2} className="size-5.5" />
              <span className="font-display text-body font-bold">{title}</span>
              <span className="text-xs">{hint}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className={cn("grid gap-3", !qrEnabled && "grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")}>
        <section aria-labelledby="recent" className={cn(TILE, "px-5 py-4")}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="recent" className="font-display text-h2 lg:text-[18px]">
              {t("recent.title")}
            </h2>
            <Link
              href={{ pathname: "/organizer/events/[id]/registrants", params }}
              className="inline-flex min-h-11 items-center rounded-sm text-small font-bold underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {t("recent.all")}
            </Link>
          </div>
          {recent.length > 0 ? (
            <table className="mt-1.5 w-full border-collapse text-sm">
              <thead>
                <tr className="border-b text-start text-xs font-bold text-muted-foreground">
                  <th scope="col" className="px-3 py-2.5 text-start">
                    {t("recent.participant")}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-start">
                    {t("recent.phone")}
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-start">
                    {t("recent.registered")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {recent.map((row, index) => {
                  const name = [row.firstName, row.lastName].filter(Boolean).join(" ");
                  return (
                    <tr key={row.id} className="border-b border-muted">
                      <td className="p-3">
                        <span className="inline-flex items-center gap-2 font-bold">
                          <span
                            aria-hidden
                            className={cn(
                              "flex size-8 shrink-0 items-center justify-center rounded-full text-caption font-extrabold",
                              AVATAR_TONES[index % AVATAR_TONES.length],
                            )}
                          >
                            {initialsOf({
                              firstName: row.firstName,
                              lastName: row.lastName,
                              name,
                            })}
                          </span>
                          <bdi>{name}</bdi>
                        </span>
                      </td>
                      <td className="p-3 tabular-nums">
                        {row.phone ? <bdi dir="ltr">{row.phone}</bdi> : "—"}
                      </td>
                      <td className="p-3">{format.relativeTime(row.createdAt, now)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="mt-3 text-small text-muted-foreground">{t("noRegistrations")}</p>
          )}
        </section>
        {qrEnabled ? null : (
          <section
            aria-labelledby="qr-offer"
            className="flex flex-col gap-3 rounded-lg bg-brand-green p-5.5 text-success-foreground"
          >
            <QrCodeIcon aria-hidden className="size-7 text-brand-lime" />
            <h2 id="qr-offer" className="font-display text-h2">
              {t("qr.title")}
            </h2>
            <p className="text-small font-medium text-border">{t("qr.body")}</p>
            <Link
              href={{ pathname: "/organizer/events/[id]/options", params }}
              className={cn(
                buttonVariants({ variant: "secondary" }),
                "h-11 self-start bg-brand-lime px-4 text-foreground",
              )}
            >
              {t("qr.cta")}
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}
