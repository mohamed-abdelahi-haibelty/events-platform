import { createTranslator } from "next-intl";
import { describe, expect, test } from "vitest";

import ar from "../../messages/ar.json";
import { getAppFormatter } from "./format";

const WESTERN_DIGITS_ONLY = /^[^٠-٩۰-۹]*$/;

// 23:30 UTC on Saturday 14 November 2026.
const LATE_EVENING_UTC = new Date("2026-11-14T23:30:00Z");

describe("dates in the event's time zone", () => {
  test("Nouakchott (UTC+0) keeps the UTC day", () => {
    const format = getAppFormatter({ locale: "fr", timeZone: "Africa/Nouakchott" });
    expect(format.dateTime(LATE_EVENING_UTC, "eventDate")).toBe("samedi 14 novembre 2026");
    expect(format.dateTime(LATE_EVENING_UTC, "eventTime")).toBe("23:30");
  });

  test("an event east of UTC is already on the next day", () => {
    const format = getAppFormatter({ locale: "fr", timeZone: "Africa/Cairo" });
    expect(format.dateTime(LATE_EVENING_UTC, "eventDate")).toBe("dimanche 15 novembre 2026");
    expect(format.dateTime(LATE_EVENING_UTC, "eventTime")).toBe("01:30");
  });

  test("an event west of UTC is still on the same day", () => {
    const format = getAppFormatter({ locale: "en", timeZone: "America/New_York" });
    expect(format.dateTime(LATE_EVENING_UTC, "eventDate")).toBe("Saturday, November 14, 2026");
  });

  test("defaults to the platform time zone", () => {
    const format = getAppFormatter({ locale: "fr" });
    expect(format.dateTime(LATE_EVENING_UTC, "eventDayMonth")).toBe("14 nov.");
  });
});

describe("Western digits in Arabic", () => {
  const format = getAppFormatter({ locale: "ar", timeZone: "Africa/Cairo" });

  test("dates and times", () => {
    const date = format.dateTime(LATE_EVENING_UTC, "eventDate");
    expect(date).toContain("15");
    expect(date).toContain("2026");
    expect(date).toMatch(WESTERN_DIGITS_ONLY);
    expect(format.dateTime(LATE_EVENING_UTC, "eventTime")).toMatch(/01:30/);
  });

  test("numbers", () => {
    expect(format.number(1250)).toBe("1,250");
    expect(format.number(0.42, "percent")).toMatch(/42/);
    expect(format.number(0.42, "percent")).toMatch(WESTERN_DIGITS_ONLY);
  });

  test("relative time", () => {
    const now = new Date("2026-11-17T23:30:00Z");
    const relative = format.relativeTime(LATE_EVENING_UTC, now);
    expect(relative).toContain("3");
    expect(relative).toMatch(WESTERN_DIGITS_ONLY);
  });

  test("plural messages from the catalogue", () => {
    const t = createTranslator({ locale: "ar", messages: ar, namespace: "validation" });
    const message = t("tooShort", { min: 12 });
    expect(message).toContain("12");
    expect(message).toMatch(WESTERN_DIGITS_ONLY);
  });
});

describe("relative time", () => {
  test("is measured from an explicit now", () => {
    const format = getAppFormatter({ locale: "fr" });
    expect(format.relativeTime(LATE_EVENING_UTC, new Date("2026-11-12T23:30:00Z"))).toBe(
      "dans 2 jours",
    );
    expect(format.relativeTime(LATE_EVENING_UTC, new Date("2026-11-14T23:35:00Z"))).toBe(
      "il y a 5 minutes",
    );
  });
});
