/**
 * Browser side of the filter form: turns its fields into the calendar's URL query.
 * Deliberately free of Zod so the filter island stays small; the server parses and
 * validates whatever URL results (`parseCalendarSearchParams`).
 */

/** The calendar results region: the sheet's close target, dimmed while results load. */
export const CALENDAR_RESULTS_ID = "calendar-results";

/** Id of the filter form, for the search field that stands outside it. */
export const FILTERS_FORM_ID = "filters-form";

const MULTI = ["domain", "type", "city"] as const;
const FILTER_NAMES = ["domain", "type", "city", "date", "sponsors"] as const;
export type FormFilterName = (typeof FILTER_NAMES)[number];

export function formEntriesToQuery(
  entries: Iterable<[string, FormDataEntryValue]>,
): Record<string, string | string[]> {
  const fields = new Map<string, string[]>();
  for (const [name, value] of entries) {
    if (typeof value !== "string" || value === "") continue;
    fields.set(name, [...(fields.get(name) ?? []), value]);
  }
  const single = (name: string) => fields.get(name)?.[0];
  const query: Record<string, string | string[]> = {};
  const search = single("q")?.trim();
  if (search) query.q = search;
  for (const name of MULTI) {
    const values = fields.get(name);
    if (values) query[name] = [...new Set(values)].sort();
  }
  const date = single("date");
  const from = single("from");
  const to = single("to");
  if (date === "custom" || date === undefined) {
    if (from || to) {
      query.date = "custom";
      if (from && to && to < from) {
        query.from = to;
        query.to = from;
      } else {
        if (from) query.from = from;
        if (to) query.to = to;
      }
    }
  } else if (date) {
    query.date = date;
  }
  if (single("sponsors") === "1") query.sponsors = "1";
  if (single("past") === "1") query.past = "1";
  if (single("view") === "for-you") query.view = "for-you";
  return query;
}

/** Filter names present in a query, for analytics. */
export function filterNamesInQuery(query: Record<string, string | string[]>): FormFilterName[] {
  return FILTER_NAMES.filter((name) => query[name] !== undefined);
}
