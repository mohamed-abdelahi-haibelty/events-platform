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
    /** "14 nov." */
    eventDayMonth: { day: "numeric", month: "short", numberingSystem: "latn" },
    /** "09:30" */
    eventTime: { hour: "2-digit", minute: "2-digit", numberingSystem: "latn" },
    /** "sam. 14 nov., 09:30" */
    eventDateTime: {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      numberingSystem: "latn",
    },
  },
  number: {
    integer: { maximumFractionDigits: 0, numberingSystem: "latn" },
    percent: { style: "percent", maximumFractionDigits: 0, numberingSystem: "latn" },
  },
} satisfies Formats;
