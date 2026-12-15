import { describe, expect, test } from "vitest";

import { commonHours, placeLines, programmeByDay } from "./event-page-text";

describe("placeLines", () => {
  test("an address that repeats the venue and the city adds only what is new", () => {
    expect(
      placeLines({
        venueName: "Palais des congrès",
        venueAddress: "Palais des Congres, Route de l’aéroport, Nouakchott",
        city: "Nouakchott",
      }),
    ).toEqual({
      venue: "Palais des congrès",
      address: "Route de l’aéroport",
      city: "Nouakchott",
    });
  });

  test("a city already in the venue's name is not said twice", () => {
    expect(
      placeLines({ venueName: "Stade de Nouadhibou", venueAddress: null, city: "Nouadhibou" }),
    ).toEqual({ venue: "Stade de Nouadhibou", address: null, city: null });
  });

  test("an address alone is kept", () => {
    expect(placeLines({ venueName: " ", venueAddress: "Tevragh Zeina", city: undefined })).toEqual({
      venue: null,
      address: "Tevragh Zeina",
      city: null,
    });
  });
});

describe("commonHours", () => {
  const day = (start: string, end: string) => ({
    startsAt: new Date(start),
    endsAt: new Date(end),
  });

  test("gives the hours every day shares, in the event's time zone", () => {
    const days = [
      day("2026-12-14T09:00Z", "2026-12-14T18:00Z"),
      day("2026-12-15T09:00Z", "2026-12-15T18:00Z"),
    ];
    expect(commonHours(days, "Africa/Nouakchott")).toEqual({ start: "09:00", end: "18:00" });
    expect(commonHours(days, "Asia/Riyadh")).toEqual({ start: "12:00", end: "21:00" });
  });

  test("gives nothing when one day differs", () => {
    expect(
      commonHours(
        [
          day("2026-12-14T09:00Z", "2026-12-14T18:00Z"),
          day("2026-12-15T10:00Z", "2026-12-15T18:00Z"),
        ],
        "Africa/Nouakchott",
      ),
    ).toBeNull();
  });
});

describe("programmeByDay", () => {
  const items = (...times: string[]) => times.map((time) => ({ time }));

  test("an earlier time starts the next day", () => {
    expect(programmeByDay(items("09:00", "14:00", "09:30", "16:00"), 2)).toEqual([
      items("09:00", "14:00"),
      items("09:30", "16:00"),
    ]);
  });

  test("stays one list when it does not match the event's days", () => {
    expect(programmeByDay(items("09:00", "14:00"), 2)).toBeNull();
    expect(programmeByDay(items("20:00", "01:00"), 1)).toBeNull();
    expect(programmeByDay([], 2)).toBeNull();
  });
});
