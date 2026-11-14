import { z } from "zod";

import {
  CALENDAR_DATE_PRESETS,
  resolveDateRange,
  type CalendarDate,
  type CalendarDatePreset,
} from "./date-range";

/** Most values one filter keeps from a URL; bounds the number of distinct cache entries. */
export const MAX_FILTER_VALUES = 20;

/** Position after which the next page starts: the last row's start and id. */
export type CalendarCursor = { startsAt: string; id: string };

/** The calendar as described by its URL. Taxonomy filters hold slugs. */
export type CalendarFilters = {
  domains: readonly string[];
  types: readonly string[];
  cities: readonly string[];
  date: CalendarDate;
  sponsors: boolean;
  /** Events that have ended, newest first, instead of upcoming ones. */
  past: boolean;
  /** The reader's interests replace the domain filter (resolved per request). */
  forYou: boolean;
  cursor: CalendarCursor | null;
};

export type TaxonomyFilterKey = "domains" | "types" | "cities";
export type FilterName = "domain" | "type" | "city" | "date" | "sponsors";

/**
 * What the cached list query receives: identifiers sorted, dates resolved, keys in a
 * fixed order, so equal filters always make the same cache key.
 */
export type ListQuery = {
  domainIds: string[];
  typeIds: string[];
  cityIds: string[];
  from: string | null;
  to: string | null;
  sponsors: boolean;
  past: boolean;
};

export function emptyCalendarFilters(): CalendarFilters {
  return {
    domains: [],
    types: [],
    cities: [],
    date: { kind: "any" },
    sponsors: false,
    past: false,
    forYou: false,
    cursor: null,
  };
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ascending = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const values = z
  .preprocess(
    (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]),
    z.array(z.string()),
  )
  .catch([]);
const first = values.transform((list) => list[0] ?? null);
const slugs = values.transform((list) =>
  [...new Set(list.flatMap((value) => value.split(",")).map((value) => value.trim()))]
    .filter((value) => value.length <= 64 && SLUG.test(value))
    .sort(ascending)
    .slice(0, MAX_FILTER_VALUES),
);
const flag = first.transform((value) => value === "1");
const localDate = first.transform((value) => {
  if (value === null || !z.iso.date().safeParse(value).success) return null;
  // Rejects dates such as 2026-02-30 that match the format but do not exist.
  return new Date(`${value}T00:00:00Z`).toISOString().startsWith(value) ? value : null;
});

const searchParamsSchema = z.object({
  domain: slugs,
  type: slugs,
  city: slugs,
  date: first,
  from: localDate,
  to: localDate,
  sponsors: flag,
  past: flag,
  view: first,
  cursor: first,
});

function isPreset(value: string | null): value is CalendarDatePreset {
  return CALENDAR_DATE_PRESETS.some((preset) => preset === value);
}

function parseDate(date: string | null, from: string | null, to: string | null): CalendarDate {
  if (isPreset(date)) return { kind: "preset", preset: date };
  // Dates without a preset are a custom range (a form filled in without JavaScript).
  if ((date !== null && date !== "custom") || (from === null && to === null))
    return { kind: "any" };
  if (from !== null && to !== null && to < from) return { kind: "custom", from: to, to: from };
  return { kind: "custom", from, to };
}

function encodeBase64Url(text: string) {
  const bytes = new TextEncoder().encode(text);
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decodeBase64Url(value: string) {
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

const cursorSchema = z.object({
  startsAt: z.iso.datetime({ precision: 6 }),
  id: z.uuid(),
});

export function encodeCursor(cursor: CalendarCursor): string {
  return encodeBase64Url(`${cursor.startsAt}|${cursor.id}`);
}

function parseCursor(value: string | null): CalendarCursor | null {
  if (value === null || value.length > 200 || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const [startsAt, id, ...rest] = decodeBase64Url(value).split("|");
    if (rest.length > 0) return null;
    const parsed = cursorSchema.safeParse({ startsAt, id });
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Reads the calendar's URL query. Unknown or malformed values are ignored, never errors. */
export function parseCalendarSearchParams(searchParams: unknown): CalendarFilters {
  const raw = searchParamsSchema.parse(
    typeof searchParams === "object" && searchParams !== null ? searchParams : {},
  );
  return {
    domains: raw.domain,
    types: raw.type,
    cities: raw.city,
    date: parseDate(raw.date, raw.from, raw.to),
    sponsors: raw.sponsors,
    past: raw.past,
    forYou: raw.view === "for-you",
    cursor: parseCursor(raw.cursor),
  };
}

/** The canonical URL query for `filters`; defaults are left out. */
export function calendarQuery(filters: CalendarFilters): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  if (filters.domains.length) query.domain = [...filters.domains];
  if (filters.types.length) query.type = [...filters.types];
  if (filters.cities.length) query.city = [...filters.cities];
  if (filters.date.kind === "preset") query.date = filters.date.preset;
  if (filters.date.kind === "custom") {
    query.date = "custom";
    if (filters.date.from) query.from = filters.date.from;
    if (filters.date.to) query.to = filters.date.to;
  }
  if (filters.sponsors) query.sponsors = "1";
  if (filters.past) query.past = "1";
  if (filters.forYou) query.view = "for-you";
  if (filters.cursor) query.cursor = encodeCursor(filters.cursor);
  return query;
}

/** A changed filter always restarts from the first page. */
export function withFilters(filters: CalendarFilters, patch: Partial<CalendarFilters>) {
  return { ...filters, ...patch, cursor: null };
}

export function toggleFilterValue(
  filters: CalendarFilters,
  key: TaxonomyFilterKey,
  slug: string,
): CalendarFilters {
  const current = filters[key];
  const next = current.includes(slug)
    ? current.filter((value) => value !== slug)
    : [...current, slug].sort(ascending);
  return withFilters(filters, { [key]: next });
}

export function withoutFilter(
  filters: CalendarFilters,
  key: TaxonomyFilterKey | "date" | "sponsors",
): CalendarFilters {
  switch (key) {
    case "date":
      return withFilters(filters, { date: { kind: "any" } });
    case "sponsors":
      return withFilters(filters, { sponsors: false });
    default:
      return withFilters(filters, { [key]: [] });
  }
}

/** Filter names in use, for analytics and the active-filter count. Never values. */
export function activeFilterNames(filters: CalendarFilters): FilterName[] {
  const names: FilterName[] = [];
  if (filters.domains.length) names.push("domain");
  if (filters.types.length) names.push("type");
  if (filters.cities.length) names.push("city");
  if (filters.date.kind !== "any") names.push("date");
  if (filters.sponsors) names.push("sponsors");
  return names;
}

type TaxonomyIds = readonly { id: string; slug: string }[];

function idsFor(slugList: readonly string[], entries: TaxonomyIds) {
  const bySlug = new Map(entries.map((entry) => [entry.slug, entry.id]));
  return slugList.flatMap((slug) => bySlug.get(slug) ?? []).sort(ascending);
}

/**
 * Turns URL filters into the cached query's argument. Unknown slugs are dropped;
 * for-you uses the reader's (known) interest domains instead of the domain filter.
 */
export function toListQuery(
  filters: CalendarFilters,
  taxonomy: { domains: TaxonomyIds; types: TaxonomyIds; cities: TaxonomyIds },
  context: { now: Date; timeZone: string; interestDomainIds?: readonly string[] },
): ListQuery {
  const knownDomains = new Set(taxonomy.domains.map((entry) => entry.id));
  const domainIds =
    filters.forYou && context.interestDomainIds
      ? [...new Set(context.interestDomainIds)].filter((id) => knownDomains.has(id)).sort(ascending)
      : idsFor(filters.domains, taxonomy.domains);
  const range = resolveDateRange(filters.date, context.now, context.timeZone);
  return {
    domainIds,
    typeIds: idsFor(filters.types, taxonomy.types),
    cityIds: idsFor(filters.cities, taxonomy.cities),
    from: range?.from ?? null,
    to: range?.to ?? null,
    sponsors: filters.sponsors,
    past: filters.past,
  };
}
