import { ArrowLeftIcon, CalendarClockIcon, PlusIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Stat } from "@/components/stat";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button-variants";
import { Card } from "@/components/ui/card";
import { toShownQuestions } from "@/features/registrations/lib/questions";
import { attendanceRate } from "@/features/reports/lib/attendance";
import { registrantName } from "@/features/registrations/lib/registrants";
import { CHECKIN, type Locale } from "@/lib/config";
import { getRateFormatter } from "@/features/reports/format-rate";
import { getAppFormatter } from "@/lib/i18n/format";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

import type { CheckInScreen } from "../queries";
import { CheckInButton } from "./check-in-button";
import { CheckInMessagesProvider } from "./check-in-messages-provider";
import { CheckInSearch } from "./check-in-search";
import { WalkInForm } from "./walk-in-form";

const initials = (first: string, last: string) =>
  `${first.charAt(0)}${last.charAt(0)}`.toLocaleUpperCase();

/**
 * The organizer's check-in screen for one event: the day selector (today by default),
 * counters, the name/phone search with one-tap validation, and the walk-in form.
 * Choosing another day than today makes each validation an explicit correction.
 */
export async function CheckInView({
  screen,
  locale,
  embedded = false,
}: {
  screen: CheckInScreen;
  locale: Locale;
  embedded?: boolean;
}) {
  const t = await getTranslations("checkIn");
  const { event, days, selectedDay, todayDayId, override, counts, q, candidates } = screen;
  const format = getAppFormatter({ locale, timeZone: event.timeZone });
  const formatRate = await getRateFormatter(format);
  const time = (at: Date) => format.dateTime(at, "eventTime");
  const methods = {
    qr: t("method.qr"),
    manual: t("method.manual"),
    walk_in: t("method.walk_in"),
  } as const;
  const pathname = "/organizer/events/[id]/check-in" as const;
  const base = {
    eventId: event.id,
    eventDayId: selectedDay.id,
    override: override && !screen.scanAgent,
  };
  const canValidate = screen.isOpen && (!screen.scanAgent || !override);
  const rate = attendanceRate(counts.present, counts.registered);

  return (
    <CheckInMessagesProvider>
      <div className="flex flex-col gap-4">
        {!embedded && (
          <>
            <Link
              href={{ pathname: "/organizer/events/[id]/overview", params: { id: event.id } }}
              className={cn(buttonVariants({ variant: "icon" }), "bg-card lg:hidden")}
              aria-label={t("back")}
            >
              <ArrowLeftIcon aria-hidden className="rtl:-scale-x-100" />
            </Link>
            <div className="flex min-w-0 flex-col gap-1">
              {/* On desktop the sidebar's event tile names the event. */}
              <p className="text-small font-semibold text-muted-foreground lg:hidden">
                <bdi>{event.title}</bdi>
              </p>
              <h1 className="font-display text-h1">{t("title")}</h1>
              <p className="text-small text-muted-foreground lg:text-sm lg:font-medium">
                {t("subtitle")}
              </p>
            </div>
          </>
        )}
        {!embedded && days.length > 1 ? (
          <nav aria-label={t("days")} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {days.map((day, index) => {
              const current = day.id === selectedDay.id;
              const date = format.dateTime(day.startsAt, "cardDate");
              return (
                <Link
                  key={day.id}
                  href={{
                    pathname,
                    params: { id: event.id },
                    query: { day: day.id, ...(q ? { q } : {}) },
                  }}
                  aria-current={current ? "page" : undefined}
                  data-day={day.dayDate}
                  className={cn(
                    "inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-small font-semibold whitespace-nowrap",
                    current ? "bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  {t("dayLabel", { number: String(index + 1), date })}
                  {day.id === todayDayId ? ` · ${t("today")}` : null}
                </Link>
              );
            })}
          </nav>
        ) : null}

        {!screen.isOpen ? (
          <p role="status" className="rounded-md bg-muted p-4 text-small font-medium">
            {t("closed")}
          </p>
        ) : override ? (
          <p
            role="status"
            data-correction
            className="flex items-start gap-2.5 rounded-md bg-warning px-3.5 py-3 text-small font-medium text-warning-foreground"
          >
            <CalendarClockIcon aria-hidden className="mt-0.5 size-4.5 shrink-0" />
            {screen.scanAgent
              ? t("notEventDayAgent")
              : todayDayId
                ? t("correction")
                : t("notEventDay")}
          </p>
        ) : null}

        <section
          aria-label={t("title")}
          className={cn(
            // Phones: the name search first, the counts below it (event-day use).
            "grid grid-cols-2 gap-2.5 max-lg:order-1 lg:gap-3",
            !embedded && days.length > 1 ? "lg:grid-cols-4" : "lg:grid-cols-3",
          )}
          data-testid="check-in-counts"
        >
          <Stat
            tone="lime"
            workspace={!embedded}
            desktopInk={!embedded}
            label={t("stats.present")}
            value={format.number(counts.present)}
            delta={t("stats.presentOf", { count: format.number(counts.registered) })}
          />
          {!embedded && (
            <Stat
              workspace
              tone="lime"
              className="hidden lg:flex"
              label={t("stats.rate")}
              value={formatRate(rate, "—")}
            />
          )}
          {!embedded && (
            <Stat
              workspace
              tone="default"
              label={t("stats.walkIns")}
              value={format.number(counts.walkIns)}
              delta={t("stats.walkInsHint")}
              deltaClassName="text-muted-foreground lg:text-success"
            />
          )}
          {days.length > 1 ? (
            <Card className="col-span-2 gap-1 px-4 py-3.5 lg:col-span-1">
              <p className="text-xs font-semibold">{t("stats.total")}</p>
              <p className="font-display text-stat tabular-nums">{format.number(counts.total)}</p>
              <p className="text-xs font-semibold text-muted-foreground">{t("stats.totalHint")}</p>
            </Card>
          ) : null}
        </section>

        <div
          className={cn(
            "grid grid-cols-1 gap-4 lg:items-start",
            !embedded && "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-3",
          )}
        >
          <section
            className={cn(
              "flex flex-col gap-2.5",
              !embedded && "lg:rounded-lg lg:bg-card lg:p-4.5 lg:pb-5",
            )}
            aria-label={t("search.label")}
          >
            <CheckInSearch
              eventId={event.id}
              dayId={selectedDay.id}
              q={q ?? ""}
              scanner={embedded}
            />
            {candidates === null ? (
              <p className="px-1 text-small text-muted-foreground">
                {t("search.hint", { count: String(CHECKIN.searchMinLength) })}
              </p>
            ) : candidates.length === 0 ? (
              <p role="status" className="rounded-lg bg-card p-4 text-small font-medium">
                {t("search.empty", { q: q ?? "" })}
              </p>
            ) : (
              <>
                <p role="status" className="sr-only">
                  {t("search.results", { count: candidates.length })}
                </p>
                <ul
                  className={cn(
                    "flex flex-col rounded-lg bg-card px-3.5 py-1",
                    !embedded && "lg:px-0",
                  )}
                >
                  {candidates.map((candidate) => (
                    <li
                      key={candidate.id}
                      data-testid="check-in-candidate"
                      className="flex flex-wrap items-center gap-2.5 border-border py-2.5 not-first:border-t"
                    >
                      <span
                        aria-hidden
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-sky text-[0.6875rem] font-bold"
                      >
                        {initials(candidate.firstName, candidate.lastName)}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={cn("font-bold", embedded ? "wrap-anywhere" : "truncate")}>
                          <bdi>
                            {registrantName({
                              first_name: candidate.firstName,
                              last_name: candidate.lastName,
                            })}
                          </bdi>
                        </span>
                        {candidate.phone ? (
                          <span className="text-xs text-muted-foreground">
                            <bdi dir="ltr">{candidate.phone}</bdi>
                          </span>
                        ) : null}
                      </span>
                      {candidate.status === "cancelled" ? (
                        <StatusBadge status="cancelled" label={t("row.cancelled")} />
                      ) : (
                        <CheckInButton
                          {...base}
                          registrationId={candidate.id}
                          disabled={!canValidate}
                          allowCorrections={!screen.scanAgent}
                          present={
                            candidate.checkIn
                              ? {
                                  id: candidate.checkIn.id,
                                  label: t("row.present", {
                                    time: time(candidate.checkIn.at),
                                    method: methods[candidate.checkIn.method],
                                  }),
                                }
                              : null
                          }
                          timeZone={event.timeZone}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="px-1 text-xs font-medium text-muted-foreground">{t("manualNote")}</p>
          </section>

          {!embedded && screen.isOpen ? (
            <section
              aria-labelledby="walk-in-title"
              className="flex flex-col gap-3 rounded-lg bg-brand-peach p-4 lg:p-5 lg:[&_input]:bg-card"
            >
              <h2
                id="walk-in-title"
                className="flex items-center gap-2.5 font-display text-h3 lg:text-[18px]"
              >
                <PlusIcon aria-hidden className="size-5.5" />
                {t("walkIn.title")}
              </h2>
              <WalkInForm
                {...base}
                questions={screen.questions}
                shown={toShownQuestions(screen.questions, locale, event.contentLocale)}
              />
            </section>
          ) : null}
        </div>
      </div>
    </CheckInMessagesProvider>
  );
}
