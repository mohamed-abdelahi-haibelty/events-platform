import { describe, expect, test } from "vitest";

import {
  buildIcs,
  escapeIcsText,
  googleCalendarUrl,
  outlookCalendarUrl,
  type CalendarExportEvent,
} from "./calendar-export";

const EVENT: CalendarExportEvent = {
  id: "019cba22-0000-7000-8000-000000000001",
  title: "English Night",
  description: "Stand-up en anglais.",
  location: "Mukhraj 8, Murooj, Riyad",
  url: "https://hec.example/fr/evenements/english-night",
  status: "published",
  days: [
    // 21:00–23:00 in Riyadh (UTC+3) is 18:00–20:00 UTC.
    { startsAt: new Date("2026-11-20T18:00:00Z"), endsAt: new Date("2026-11-20T20:00:00Z") },
  ],
};
const STAMP = new Date("2026-11-14T12:00:00Z");
const HOST = "hec.example";

function unfold(ics: string) {
  return ics.replace(/\r\n /g, "");
}

describe(".ics builder", () => {
  test("single day: one VEVENT with UTC instants, CRLF line ends", () => {
    const ics = buildIcs(EVENT, { stamp: STAMP, host: HOST });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.split("\r\n").every((line) => !line.includes("\n"))).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("DTSTART:20261120T180000Z\r\n");
    expect(ics).toContain("DTEND:20261120T200000Z\r\n");
    expect(ics).toContain("DTSTAMP:20261114T120000Z\r\n");
    expect(ics).toContain(`UID:${EVENT.id}-1@${HOST}\r\n`);
    expect(ics).toContain(`PRODID:-//Events.mr//${HOST}//EN\r\n`);
    expect(ics).toContain("STATUS:CONFIRMED\r\n");
    expect(unfold(ics)).toContain(`URL:${EVENT.url}\r\n`);
  });

  test("time zone: the instant is kept, so every calendar shows the local time", () => {
    // 09:30 in Nouakchott (UTC+0) and 09:30 in Riyadh (UTC+3) are different instants.
    const nouakchott = buildIcs(
      {
        ...EVENT,
        days: [
          { startsAt: new Date("2026-11-20T09:30:00Z"), endsAt: new Date("2026-11-20T11:00:00Z") },
        ],
      },
      { stamp: STAMP, host: HOST },
    );
    expect(nouakchott).toContain("DTSTART:20261120T093000Z");
    const riyadh = buildIcs(
      {
        ...EVENT,
        days: [
          { startsAt: new Date("2026-11-20T06:30:00Z"), endsAt: new Date("2026-11-20T08:00:00Z") },
        ],
      },
      { stamp: STAMP, host: HOST },
    );
    expect(riyadh).toContain("DTSTART:20261120T063000Z");
  });

  test("multi-day: one VEVENT per day with its own hours and a stable UID", () => {
    const ics = buildIcs(
      {
        ...EVENT,
        days: [
          { startsAt: new Date("2026-12-01T09:00:00Z"), endsAt: new Date("2026-12-01T17:00:00Z") },
          { startsAt: new Date("2026-12-02T09:00:00Z"), endsAt: new Date("2026-12-02T13:00:00Z") },
        ],
      },
      { stamp: STAMP, host: HOST },
    );
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTSTART:20261201T090000Z\r\nDTEND:20261201T170000Z");
    expect(ics).toContain("DTSTART:20261202T090000Z\r\nDTEND:20261202T130000Z");
    expect(ics).toContain(`UID:${EVENT.id}-2@${HOST}`);
  });

  test("cancelled events are exported as cancelled", () => {
    expect(buildIcs({ ...EVENT, status: "cancelled" }, { stamp: STAMP, host: HOST })).toContain(
      "STATUS:CANCELLED",
    );
  });

  test("escapes commas, semicolons, backslashes and newlines in text", () => {
    expect(escapeIcsText("a, b; c\\d\nsecond\r\nthird")).toBe("a\\, b\\; c\\\\d\\nsecond\\nthird");
    const ics = buildIcs(
      { ...EVENT, title: "Forum, édition 2; Nouakchott", description: "Ligne 1\nLigne 2" },
      { stamp: STAMP, host: HOST },
    );
    expect(unfold(ics)).toContain("SUMMARY:Forum\\, édition 2\\; Nouakchott\r\n");
    expect(unfold(ics)).toContain("DESCRIPTION:Ligne 1\\nLigne 2");
  });

  test("folds long lines at 75 octets without splitting an Arabic character", () => {
    const title = "ملتقى نواكشوط الدولي للتقنية والابتكار والتحول الرقمي في موريتانيا";
    const ics = buildIcs({ ...EVENT, title }, { stamp: STAMP, host: HOST });
    for (const line of ics.split("\r\n"))
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    expect(unfold(ics)).toContain(`SUMMARY:${title}\r\n`);
    // No replacement characters: every fold falls between characters.
    expect(ics).not.toContain("�");
  });
});

describe("calendar links", () => {
  const multi = {
    ...EVENT,
    days: [
      { startsAt: new Date("2026-12-01T09:00:00Z"), endsAt: new Date("2026-12-01T17:00:00Z") },
      { startsAt: new Date("2026-12-02T09:00:00Z"), endsAt: new Date("2026-12-02T13:00:00Z") },
    ],
  };

  test("Google Calendar: UTC dates spanning the whole event, encoded text", () => {
    const url = new URL(googleCalendarUrl({ ...multi, title: "Forum & co" }));
    expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("text")).toBe("Forum & co");
    expect(url.searchParams.get("dates")).toBe("20261201T090000Z/20261202T130000Z");
    expect(url.searchParams.get("location")).toBe(EVENT.location);
    expect(url.searchParams.get("details")).toContain(EVENT.url);
  });

  test("Outlook: ISO instants spanning the whole event", () => {
    const url = new URL(outlookCalendarUrl(multi));
    expect(url.hostname).toBe("outlook.live.com");
    expect(url.searchParams.get("subject")).toBe(EVENT.title);
    expect(url.searchParams.get("startdt")).toBe("2026-12-01T09:00:00.000Z");
    expect(url.searchParams.get("enddt")).toBe("2026-12-02T13:00:00.000Z");
    expect(url.searchParams.get("body")).toContain(EVENT.url);
  });
});
