import { describe, expect, test } from "vitest";

import {
  activeFilterNames,
  calendarQuery,
  emptyCalendarFilters,
  parseCalendarSearchParams,
  toListQuery,
  toggleFilterValue,
  isNarrowed,
  withoutAnyFilter,
  withoutFilter,
  type CalendarFilters,
} from "./calendar-filters";

const NOW = new Date("2026-11-18T09:00:00Z"); // Wednesday in Nouakchott (UTC+0)
const ZONE = "Africa/Nouakchott";
const entries = (prefix: string, slugs: string[]) =>
  slugs.map((slug, index) => ({ id: `${prefix}-${index}`, slug }));
const TAXONOMY = {
  domains: entries("d", ["culture", "humour", "musique"]),
  types: entries("t", ["concert", "forum"]),
  cities: entries("c", ["nouakchott", "kiffa", "nouadhibou"]),
};

describe("parseCalendarSearchParams", () => {
  test("no parameters is the unfiltered upcoming calendar", () => {
    expect(parseCalendarSearchParams({})).toEqual(emptyCalendarFilters());
  });

  test("repeated and comma-separated values combine, deduplicated and sorted", () => {
    const filters = parseCalendarSearchParams({
      domain: ["musique", "humour,culture", "musique"],
      type: "forum,concert",
      city: ["kiffa"],
      sponsors: "1",
    });
    expect(filters.domains).toEqual(["culture", "humour", "musique"]);
    expect(filters.types).toEqual(["concert", "forum"]);
    expect(filters.cities).toEqual(["kiffa"]);
    expect(filters.sponsors).toBe(true);
  });

  test("malformed values are ignored, not errors", () => {
    const filters = parseCalendarSearchParams({
      domain: ["Musique!", "", "../x", "ok-slug"],
      sponsors: "yes",
      past: "true",
      date: "next-year",
      from: "2026-13-40",
      cursor: "not-a-cursor",
      view: "everything",
      unknown: "value",
    });
    expect(filters).toEqual({ ...emptyCalendarFilters(), domains: ["ok-slug"] });
  });

  test("the number of values per filter is bounded", () => {
    const many = Array.from({ length: 40 }, (_, index) => `slug-${String(index).padStart(2, "0")}`);
    expect(parseCalendarSearchParams({ city: many }).cities).toHaveLength(20);
  });

  test("date presets and the custom range", () => {
    expect(parseCalendarSearchParams({ date: "this-week" }).date).toEqual({
      kind: "preset",
      preset: "this-week",
    });
    expect(
      parseCalendarSearchParams({ date: "custom", from: "2026-12-10", to: "2026-12-01" }).date,
    ).toEqual({ kind: "custom", from: "2026-12-01", to: "2026-12-10" });
    expect(parseCalendarSearchParams({ date: "custom", to: "2026-12-01" }).date).toEqual({
      kind: "custom",
      from: null,
      to: "2026-12-01",
    });
    // A custom range without any valid date filters nothing; dates alone are a range.
    expect(parseCalendarSearchParams({ date: "custom", from: "x" }).date).toEqual({ kind: "any" });
    expect(parseCalendarSearchParams({ from: "2026-12-10" }).date).toEqual({
      kind: "custom",
      from: "2026-12-10",
      to: null,
    });
    expect(parseCalendarSearchParams({ date: "soon", from: "2026-12-10" }).date).toEqual({
      kind: "any",
    });
  });

  test("past, for-you view and a well-formed cursor", () => {
    const cursor = Buffer.from(
      "2026-11-20T10:00:00.000000Z|019cba22-0000-7000-8000-000000000001",
    ).toString("base64url");
    const filters = parseCalendarSearchParams({ past: "1", view: "for-you", cursor });
    expect(filters.past).toBe(true);
    expect(filters.forYou).toBe(true);
    expect(filters.cursor).toEqual({
      startsAt: "2026-11-20T10:00:00.000000Z",
      id: "019cba22-0000-7000-8000-000000000001",
    });
  });
});

describe("calendarQuery", () => {
  test("round-trips through the parser and leaves out defaults", () => {
    const filters: CalendarFilters = {
      ...emptyCalendarFilters(),
      domains: ["humour", "musique"],
      cities: ["kiffa"],
      date: { kind: "custom", from: "2026-12-01", to: null },
      sponsors: true,
    };
    const query = calendarQuery(filters);
    expect(query).toEqual({
      domain: ["humour", "musique"],
      city: ["kiffa"],
      date: "custom",
      from: "2026-12-01",
      sponsors: "1",
    });
    expect(parseCalendarSearchParams(query)).toEqual(filters);
    expect(calendarQuery(emptyCalendarFilters())).toEqual({});
  });

  test("toggling and removing values keep the other filters and drop the cursor", () => {
    const base = parseCalendarSearchParams({
      domain: "humour",
      city: "kiffa",
      cursor: Buffer.from(
        "2026-11-20T10:00:00.000000Z|019cba22-0000-7000-8000-000000000001",
      ).toString("base64url"),
    });
    const added = toggleFilterValue(base, "domains", "culture");
    expect(added.domains).toEqual(["culture", "humour"]);
    expect(added.cursor).toBeNull();
    expect(toggleFilterValue(added, "domains", "humour").domains).toEqual(["culture"]);
    expect(withoutFilter(added, "cities").cities).toEqual([]);
    expect(withoutFilter(added, "cities").domains).toEqual(["culture", "humour"]);
  });
});

describe("search", () => {
  test("is read from q, kept in the URL and cleared with the filters", () => {
    const filters = parseCalendarSearchParams({ q: "  Rock  Night ", city: "kiffa", past: "1" });
    expect(filters.search).toBe("Rock Night");
    expect(calendarQuery(filters)).toEqual({ q: "Rock Night", city: ["kiffa"], past: "1" });
    expect(calendarQuery(withoutAnyFilter(filters))).toEqual({ past: "1" });
  });

  test("capitals make no second cache entry, and one letter is no search", () => {
    const query = (q: string) =>
      toListQuery(parseCalendarSearchParams({ q }), TAXONOMY, { now: NOW, timeZone: ZONE });
    expect(query("ROCK")).toEqual(query("rock"));
    expect(query("r").search).toBeNull();
  });

  test("a search or a filter narrows the view; the view itself does not", () => {
    expect(isNarrowed(parseCalendarSearchParams({ q: "rock" }))).toBe(true);
    expect(isNarrowed(parseCalendarSearchParams({ city: "kiffa" }))).toBe(true);
    expect(isNarrowed(parseCalendarSearchParams({ past: "1", view: "for-you" }))).toBe(false);
  });
});

describe("activeFilterNames", () => {
  test("names only, in a fixed order, never values", () => {
    const filters = parseCalendarSearchParams({
      sponsors: "1",
      city: "kiffa",
      date: "today",
      domain: "humour",
    });
    expect(activeFilterNames(filters)).toEqual(["domain", "city", "date", "sponsors"]);
    expect(activeFilterNames(emptyCalendarFilters())).toEqual([]);
  });
});

describe("toListQuery", () => {
  test("maps slugs to identifiers and ignores unknown slugs", () => {
    const filters = parseCalendarSearchParams({
      domain: ["musique", "inconnu"],
      city: "nouadhibou",
      type: "forum",
    });
    expect(toListQuery(filters, TAXONOMY, { now: NOW, timeZone: ZONE })).toEqual({
      search: null,
      domainIds: ["d-2"],
      typeIds: ["t-1"],
      cityIds: ["c-2"],
      excludedCityIds: [],
      from: null,
      to: null,
      sponsors: false,
      past: false,
    });
  });

  test("the same filters in any order produce the same cache key", () => {
    const a = parseCalendarSearchParams({
      domain: ["musique", "culture"],
      city: "kiffa,nouakchott",
    });
    const b = parseCalendarSearchParams({
      city: ["nouakchott", "kiffa"],
      domain: "culture,musique",
    });
    const keyA = JSON.stringify(toListQuery(a, TAXONOMY, { now: NOW, timeZone: ZONE }));
    const keyB = JSON.stringify(toListQuery(b, TAXONOMY, { now: NOW, timeZone: ZONE }));
    expect(keyA).toBe(keyB);
    // Identifier order follows the identifiers, not the slugs' display order.
    expect(JSON.parse(keyA)).toMatchObject({ domainIds: ["d-0", "d-2"], cityIds: ["c-0", "c-1"] });
  });

  test("for-you lists the reader's domains; a domain in the URL is dropped, not shown as active", () => {
    const filters = parseCalendarSearchParams({
      view: "for-you",
      domain: "culture",
      city: "kiffa",
    });
    expect(filters.domains).toEqual([]);
    expect(activeFilterNames(filters)).toEqual(["city"]);
    const query = toListQuery(filters, TAXONOMY, {
      now: NOW,
      timeZone: ZONE,
      interestDomainIds: ["d-2", "d-1", "unknown-domain"],
    });
    expect(query.domainIds).toEqual(["d-1", "d-2"]);
    expect(query.cityIds).toEqual(["c-1"]);
  });

  test("the date preset resolves to local dates", () => {
    const filters = parseCalendarSearchParams({ date: "this-week", past: "1", sponsors: "1" });
    expect(toListQuery(filters, TAXONOMY, { now: NOW, timeZone: ZONE })).toMatchObject({
      from: "2026-11-18",
      to: "2026-11-22",
      past: true,
      sponsors: true,
    });
  });
});
