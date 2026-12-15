import { XIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import type { Locale } from "@/lib/config";
import { getAppFormatter } from "@/lib/i18n/format";
import { LinkPending } from "@/components/link-pending";
import { Link } from "@/lib/i18n/navigation";

import {
  calendarQuery,
  toggleFilterValue,
  withFilters,
  withoutAnyFilter,
  withoutFilter,
  type CalendarFilters,
  type TaxonomyFilterKey,
} from "../lib/calendar-filters";
import { CALENDAR_RESULTS_ID } from "../lib/calendar-form";
import type { FilterFieldsLabels, FilterOption } from "./filter-fields";

type Props = {
  filters: CalendarFilters;
  options: Record<TaxonomyFilterKey, FilterOption[]>;
  labels: FilterFieldsLabels;
  locale: Locale;
};

const CHIP =
  "inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3.5 text-small font-semibold whitespace-nowrap hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

function formatLocalDate(value: string, locale: Locale) {
  // Local calendar dates: format them at noon UTC so no zone moves the day.
  return getAppFormatter({ locale, timeZone: "UTC" }).dateTime(
    new Date(`${value}T12:00:00Z`),
    "eventCardDate",
  );
}

/** Each active filter as a link that removes it, then "Clear all". Works without JavaScript. */
export async function ActiveFilterChips({ filters, options, labels, locale }: Props) {
  const t = await getTranslations("calendar.chips");
  const chips: { key: string; label: string; next: CalendarFilters }[] = [];
  if (filters.search)
    chips.push({
      key: "search",
      label: t("search", { text: filters.search }),
      next: withFilters(filters, { search: null }),
    });
  for (const key of ["domains", "types", "cities"] as const) {
    const names = new Map(options[key].map((option) => [option.slug, option.label]));
    for (const slug of filters[key]) {
      const label = names.get(slug);
      if (label)
        chips.push({ key: `${key}:${slug}`, label, next: toggleFilterValue(filters, key, slug) });
    }
  }
  if (filters.date.kind === "preset")
    chips.push({
      key: "date",
      label: labels.presets[filters.date.preset],
      next: withoutFilter(filters, "date"),
    });
  if (filters.date.kind === "custom") {
    const { from, to } = filters.date;
    const label =
      from && to
        ? t("range", { from: formatLocalDate(from, locale), to: formatLocalDate(to, locale) })
        : from
          ? t("rangeFrom", { from: formatLocalDate(from, locale) })
          : t("rangeTo", { to: formatLocalDate(to ?? "", locale) });
    chips.push({ key: "date", label, next: withoutFilter(filters, "date") });
  }
  if (filters.sponsors)
    chips.push({
      key: "sponsors",
      label: labels.sponsors,
      next: withoutFilter(filters, "sponsors"),
    });
  if (chips.length === 0) return null;

  const cleared = withoutAnyFilter(filters);
  return (
    <nav aria-label={t("label")}>
      <ul className="scrollbar-none flex gap-2 overflow-x-auto py-1 lg:flex-wrap">
        {chips.map((chip) => (
          <li key={chip.key} className="shrink-0">
            <Link
              href={{ pathname: "/events", query: calendarQuery(chip.next) }}
              aria-label={t("remove", { name: chip.label })}
              className={CHIP}
              scroll={false}
            >
              <XIcon aria-hidden className="size-3.75" />
              {chip.label}
              <LinkPending busyRegion={CALENDAR_RESULTS_ID} />
            </Link>
          </li>
        ))}
        <li className="shrink-0">
          <Link
            href={{ pathname: "/events", query: calendarQuery(cleared) }}
            className="inline-flex h-9 items-center px-2 text-small font-bold underline underline-offset-4 focus-visible:rounded-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            scroll={false}
          >
            {t("clearAll")}
            <LinkPending busyRegion={CALENDAR_RESULTS_ID} />
          </Link>
        </li>
      </ul>
    </nav>
  );
}
