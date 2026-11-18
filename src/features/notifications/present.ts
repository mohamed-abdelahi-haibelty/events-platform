import "server-only";

import { DEFAULT_TIME_ZONE, type Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { startOfLocalDay } from "@/lib/push/policy";

import type { NotificationItem } from "./queries";

export type NotificationGroup = "today" | "thisWeek" | "earlier";
export type PresentedNotification = Omit<NotificationItem, "createdAt"> & {
  group: NotificationGroup;
  /** "09:00" today, "jeu." this week, "12 nov." before. */
  when: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Groups and dates for the list, in the app's time zone. */
export function presentNotifications(
  items: readonly NotificationItem[],
  locale: Locale,
  now: Date,
): PresentedNotification[] {
  const format = getAppFormatter({ locale, timeZone: DEFAULT_TIME_ZONE });
  const today = startOfLocalDay(now, DEFAULT_TIME_ZONE).getTime();
  return items.map(({ createdAt, ...item }) => {
    const at = new Date(createdAt);
    const group: NotificationGroup =
      at.getTime() >= today ? "today" : at.getTime() >= today - 6 * DAY_MS ? "thisWeek" : "earlier";
    const when =
      group === "today"
        ? format.dateTime(at, "eventTime")
        : group === "thisWeek"
          ? format.dateTime(at, "weekdayShort")
          : format.dateTime(at, "eventDayMonth");
    return { ...item, group, when };
  });
}
