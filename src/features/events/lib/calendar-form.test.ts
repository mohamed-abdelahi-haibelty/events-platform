import { describe, expect, test } from "vitest";

import { calendarQuery, parseCalendarSearchParams } from "./calendar-filters";
import { filterNamesInQuery, formEntriesToQuery } from "./calendar-form";

const form = (entries: [string, string][]) => formEntriesToQuery(entries);

describe("formEntriesToQuery", () => {
  test("multi-value fields are kept as sorted lists, empty fields dropped", () => {
    expect(
      form([
        ["domain", "musique"],
        ["domain", "culture"],
        ["city", "kiffa"],
        ["date", "this-week"],
        ["from", ""],
        ["to", ""],
        ["sponsors", "1"],
      ]),
    ).toEqual({
      domain: ["culture", "musique"],
      city: ["kiffa"],
      date: "this-week",
      sponsors: "1",
    });
  });

  test("a custom range keeps its dates; a preset drops them", () => {
    expect(
      form([
        ["date", "custom"],
        ["from", "2026-12-01"],
        ["to", ""],
      ]),
    ).toEqual({ date: "custom", from: "2026-12-01" });
    expect(
      form([
        ["date", "today"],
        ["from", "2026-12-01"],
      ]),
    ).toEqual({ date: "today" });
    expect(form([["date", "custom"]])).toEqual({});
    expect(form([["to", "2026-12-01"]])).toEqual({ date: "custom", to: "2026-12-01" });
  });

  test("the view and past markers survive a filter change", () => {
    expect(
      form([
        ["view", "for-you"],
        ["past", "1"],
      ]),
    ).toEqual({ past: "1", view: "for-you" });
  });

  test("agrees with the server's canonical query", () => {
    const entries: [string, string][] = [
      ["type", "forum"],
      ["type", "concert"],
      ["date", "custom"],
      ["from", "2026-12-01"],
      ["to", "2026-12-09"],
      ["sponsors", "1"],
    ];
    const query = form(entries);
    expect(calendarQuery(parseCalendarSearchParams(query))).toEqual(query);
  });
});

describe("filterNamesInQuery", () => {
  test("names the filters in use, never their values", () => {
    expect(
      filterNamesInQuery({ city: ["kiffa"], sponsors: "1", view: "for-you", domain: ["x"] }),
    ).toEqual(["domain", "city", "sponsors"]);
  });
});
