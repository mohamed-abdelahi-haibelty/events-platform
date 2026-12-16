import "server-only";

import { TZDate } from "@date-fns/tz";
import { differenceInCalendarDays } from "date-fns";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";

const HOUR = 60 * 60 * 1000;

/** Words of the lists of people to call: how long they have waited, when their event is. */
export async function getWaitLabels(locale: Locale) {
  const t = await getTranslations("adminCall");
  return {
    late: t("late"),
    /** "Attend depuis 4 jours"; hours during the first day, the minute it arrives apart. */
    waiting(since: Date, now: Date) {
      const hours = Math.floor((now.getTime() - since.getTime()) / HOUR);
      if (hours < 1) return t("waitingNow");
      return hours < 24
        ? t("waitingHours", { count: hours })
        : t("waitingDays", { count: Math.floor(hours / 24) });
    },
    /** "23 déc. 2026 · dans 7 jours", in the event's time zone. */
    event(event: { startsAt: Date; endsAt: Date; timezone: string; status: string }, now: Date) {
      const date = getAppFormatter({ locale, timeZone: event.timezone }).dateTime(
        event.startsAt,
        "eventCardDate",
      );
      const days = differenceInCalendarDays(
        new TZDate(event.startsAt, event.timezone),
        new TZDate(now, event.timezone),
      );
      const when =
        event.status === "cancelled"
          ? t("eventCancelled")
          : event.endsAt < now
            ? t("eventOver")
            : days <= 0
              ? t("eventToday")
              : t("eventIn", { count: days });
      return `${date} · ${when}`;
    },
    /** A calendar day ("2026-12-20"): noon UTC keeps the same day in every zone. */
    day: (iso: string) =>
      getAppFormatter({ locale, timeZone: "UTC" }).dateTime(
        new Date(`${iso}T12:00:00Z`),
        "eventCardDate",
      ),
  };
}
