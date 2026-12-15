import type { Formats } from "next-intl";

/**
 * Named date and number formats, shared by `getAppFormatter` and ICU messages
 * (`{date, date, eventDate}`). Every format pins Western digits (`latn`): Arabic uses
 * 0–9 for dates, counts and phone numbers, whatever the runtime's default.
 */
export const formats = {
  dateTime: {
    emailTime: { hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" },
    emailDateTime: {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      numberingSystem: "latn",
    },
    /** "samedi 14 novembre 2026" */
    eventDate: {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      numberingSystem: "latn",
    },
    /** "14 novembre 2026", and its ranges: "14–20 décembre 2026" */
    eventLongDate: { day: "numeric", month: "long", year: "numeric", numberingSystem: "latn" },
    /** "ven. 20 nov. 2026" (event page date tile) */
    eventWeekdayDate: {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      numberingSystem: "latn",
    },
    /** "14 nov." */
    eventDayMonth: { day: "numeric", month: "short", numberingSystem: "latn" },
    /** "20 nov. 2026" (event cards) */
    eventCardDate: { day: "numeric", month: "short", year: "numeric", numberingSystem: "latn" },
    /** "ven. 20 nov." (registration card date tile) */
    cardDate: { weekday: "short", day: "numeric", month: "short", numberingSystem: "latn" },
    /** "05" (date badge) */
    eventDayNumber: { day: "2-digit", numberingSystem: "latn" },
    /** "déc." (date badge) */
    eventMonthShort: { month: "short", numberingSystem: "latn" },
    /** "novembre 2026" (calendar month headings) */
    eventMonthYear: { month: "long", year: "numeric", numberingSystem: "latn" },
    /** "vendredi" (beside a date tile) */
    weekdayLong: { weekday: "long", numberingSystem: "latn" },
    /** "jeu." (notifications of this week) */
    weekdayShort: { weekday: "short", numberingSystem: "latn" },
    /** "09:30", 24-hour in every language (the design never uses AM/PM). */
    eventTime: { hour: "2-digit", minute: "2-digit", hourCycle: "h23", numberingSystem: "latn" },
    /** "12 nov. 2026, 13:40" (admin console: applications, audit entries) */
    adminDateTime: {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      numberingSystem: "latn",
    },
    /** "sam. 14 nov., 09:30" */
    eventDateTime: {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      numberingSystem: "latn",
    },
  },
  number: {
    integer: { maximumFractionDigits: 0, numberingSystem: "latn" },
    percent: { style: "percent", maximumFractionDigits: 0, numberingSystem: "latn" },
  },
} satisfies Formats;
