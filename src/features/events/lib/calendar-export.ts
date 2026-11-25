import { APP_NAME } from "@/lib/config";

/** What an exported calendar entry needs; text is already in the reader's language. */
export type CalendarExportEvent = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  /** Canonical event page URL. */
  url: string;
  status: "published" | "cancelled";
  /** One entry per event day, in order; instants in UTC. */
  days: { startsAt: Date; endsAt: Date }[];
};

const MAX_LINE_OCTETS = 75;
const encoder = new TextEncoder();

/** RFC 5545 TEXT: backslash, semicolon, comma and newlines are escaped. */
export function escapeIcsText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** `20261120T180000Z`: a UTC instant, so every calendar converts it to local time. */
function utcStamp(date: Date) {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** Folds a content line at 75 octets, never inside a multi-byte character. */
function fold(line: string) {
  const parts: string[] = [];
  let current = "";
  let octets = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    // Continuation lines start with a space, which counts towards their 75 octets.
    const limit = parts.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
    if (octets + size > limit) {
      parts.push(current);
      current = "";
      octets = 0;
    }
    current += char;
    octets += size;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

/**
 * An iCalendar file with one VEVENT per event day (multi-day events keep each day's
 * own hours). Times are UTC instants, which Google, Apple and Outlook calendars
 * show in the reader's local time without a VTIMEZONE block.
 */
export function buildIcs(event: CalendarExportEvent, options: { stamp: Date; host: string }) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${APP_NAME}//${options.host}//EN`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  event.days.forEach((day, index) => {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${event.id}-${index + 1}@${options.host}`,
      `DTSTAMP:${utcStamp(options.stamp)}`,
      `DTSTART:${utcStamp(day.startsAt)}`,
      `DTEND:${utcStamp(day.endsAt)}`,
      `SUMMARY:${escapeIcsText(event.title)}`,
      ...(event.description ? [`DESCRIPTION:${escapeIcsText(event.description)}`] : []),
      ...(event.location ? [`LOCATION:${escapeIcsText(event.location)}`] : []),
      `URL:${event.url}`,
      `STATUS:${event.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
      "END:VEVENT",
    );
  });
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

function span(event: CalendarExportEvent) {
  const first = event.days[0];
  const last = event.days.at(-1);
  if (!first || !last) throw new Error("A calendar entry needs at least one day.");
  return { start: first.startsAt, end: last.endsAt };
}

function details(event: CalendarExportEvent) {
  return event.description ? `${event.description}\n\n${event.url}` : event.url;
}

/** Google Calendar "add event" link spanning the whole event. */
export function googleCalendarUrl(event: CalendarExportEvent) {
  const { start, end } = span(event);
  const url = new URL("https://calendar.google.com/calendar/render");
  url.searchParams.set("action", "TEMPLATE");
  url.searchParams.set("text", event.title);
  url.searchParams.set("dates", `${utcStamp(start)}/${utcStamp(end)}`);
  url.searchParams.set("details", details(event));
  if (event.location) url.searchParams.set("location", event.location);
  return url.toString();
}

/** Outlook.com "add event" link spanning the whole event. */
export function outlookCalendarUrl(event: CalendarExportEvent) {
  const { start, end } = span(event);
  const url = new URL("https://outlook.live.com/calendar/0/action/compose");
  url.searchParams.set("rru", "addevent");
  url.searchParams.set("subject", event.title);
  url.searchParams.set("startdt", start.toISOString());
  url.searchParams.set("enddt", end.toISOString());
  url.searchParams.set("body", details(event));
  if (event.location) url.searchParams.set("location", event.location);
  return url.toString();
}
