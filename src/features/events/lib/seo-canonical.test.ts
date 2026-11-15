import { expect, it } from "vitest";
import { resolveCalendarCanonical } from "./seo-canonical";
import { parseCalendarSearchParams } from "./calendar-filters";

it("maps exactly one taxonomy filter to a landing", () => {
  for (const kind of ["city", "domain", "type"])
    expect(resolveCalendarCanonical(parseCalendarSearchParams({ [kind]: "nouakchott" }))).toEqual({
      path: { pathname: `/events/${kind}/[slug]`, params: { slug: "nouakchott" } },
      noindex: false,
    });
});
it("maps this month only", () => {
  expect(resolveCalendarCanonical(parseCalendarSearchParams({ date: "this-month" }))).toEqual({
    path: "/events/this-month",
    noindex: false,
  });
});
it("keeps the unfiltered calendar indexable", () => {
  expect(resolveCalendarCanonical(parseCalendarSearchParams({}))).toEqual({
    path: "/events",
    noindex: false,
  });
});
it("excludes combinations, custom dates, past, personalization and pagination", () => {
  for (const query of [
    { city: "a,b" },
    { city: "a", domain: "b" },
    { date: "today" },
    { from: "2026-11-01" },
    { sponsors: "1" },
    { past: "1" },
    { view: "for-you" },
    { city: "a", date: "this-month" },
  ])
    expect(resolveCalendarCanonical(parseCalendarSearchParams(query))).toEqual({
      path: "/events",
      noindex: true,
    });
});
