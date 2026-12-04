import { CalendarIcon, CheckIcon } from "lucide-react";
import type { ReactNode } from "react";

import { DateField } from "@/components/date-field";
import type { Locale } from "@/lib/config";
import { cn } from "@/lib/utils";

import type { CalendarFilters } from "../lib/calendar-filters";
import { CALENDAR_DATE_PRESETS, type CalendarDatePreset } from "../lib/date-range";

export type FilterOption = { slug: string; label: string };

export type FilterFieldsLabels = {
  date: string;
  presets: Record<CalendarDatePreset | "custom", string>;
  from: string;
  to: string;
  pickDate: string;
  city: string;
  domain: string;
  type: string;
  sponsors: string;
  sponsorsHint: string;
};

type Props = {
  filters: CalendarFilters;
  options: { domains: FilterOption[]; types: FilterOption[]; cities: FilterOption[] };
  labels: FilterFieldsLabels;
  locale: Locale;
};

// A 36px pill with a 44px tap area; the native input stays focusable and announced.
const CHIP =
  "group relative inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-muted px-3.5 text-small font-semibold transition-colors duration-180 ease-out-soft select-none before:absolute before:inset-x-0 before:-inset-y-1 has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 motion-reduce:transition-none";
const SINGLE = "has-checked:bg-primary has-checked:text-primary-foreground";
const MULTI = "has-checked:bg-brand-lime";

function Section({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2 border-b border-border pb-4 last:border-b-0 last:pb-0">
      <legend className="mb-2 text-small font-bold">{legend}</legend>
      {children}
    </fieldset>
  );
}

function MultiChoice({
  name,
  options,
  selected,
}: {
  name: "domain" | "type" | "city";
  options: FilterOption[];
  selected: readonly string[];
}) {
  return (
    <div className="flex flex-wrap gap-2 lg:gap-1.5">
      {options.map((option) => (
        <label key={option.slug} className={cn(CHIP, MULTI)}>
          <input
            type="checkbox"
            name={name}
            value={option.slug}
            defaultChecked={selected.includes(option.slug)}
            className="sr-only"
          />
          <CheckIcon aria-hidden className="hidden size-3.75 group-has-checked:block" />
          {option.label}
        </label>
      ))}
    </div>
  );
}

/**
 * The filter form's fields. Plain inputs, so the form works without JavaScript (the
 * date picker starts as a native date input); the labels look like chips. Text comes from the caller (catalogues).
 */
export function FilterFields({ filters, options, labels, locale }: Props) {
  const preset = filters.date.kind === "preset" ? filters.date.preset : null;
  const custom = filters.date.kind === "custom" ? filters.date : null;
  return (
    <div className="flex flex-col gap-4">
      <Section legend={labels.date}>
        <div className="flex flex-wrap gap-2 lg:gap-1.5">
          {CALENDAR_DATE_PRESETS.map((value) => (
            <label key={value} className={cn(CHIP, SINGLE)}>
              <input
                type="radio"
                name="date"
                value={value}
                defaultChecked={preset === value}
                className="sr-only"
              />
              {labels.presets[value]}
            </label>
          ))}
          <label className={cn(CHIP, SINGLE)}>
            <input
              type="radio"
              name="date"
              value="custom"
              defaultChecked={custom !== null}
              className="sr-only"
            />
            <CalendarIcon aria-hidden className="size-3.75" />
            {labels.presets.custom}
          </label>
        </div>
        <div className="hidden grid-cols-2 gap-2 [fieldset:has(input[value=custom]:checked)_&]:grid">
          {(["from", "to"] as const).map((bound) => (
            <div key={bound} className="flex flex-col gap-1.5">
              <label htmlFor={`filter-${bound}`} className="text-xs font-semibold">
                {labels[bound]}
              </label>
              <DateField
                id={`filter-${bound}`}
                name={bound}
                defaultValue={custom?.[bound] ?? ""}
                locale={locale}
                placeholder={labels.pickDate}
              />
            </div>
          ))}
        </div>
      </Section>
      <Section legend={labels.city}>
        <MultiChoice name="city" options={options.cities} selected={filters.cities} />
      </Section>
      <Section legend={labels.domain}>
        <MultiChoice name="domain" options={options.domains} selected={filters.domains} />
      </Section>
      <Section legend={labels.type}>
        <MultiChoice name="type" options={options.types} selected={filters.types} />
      </Section>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
        <span className="flex flex-col">
          <span className="text-small font-semibold">{labels.sponsors}</span>
          <span className="text-xs text-muted-foreground">{labels.sponsorsHint}</span>
        </span>
        <input
          type="checkbox"
          name="sponsors"
          value="1"
          defaultChecked={filters.sponsors}
          className="relative h-8 w-13 shrink-0 cursor-pointer appearance-none rounded-full bg-on-primary-muted transition-colors duration-180 before:absolute before:start-1 before:top-1 before:size-6 before:rounded-full before:bg-card before:transition-transform before:duration-180 checked:bg-success checked:before:translate-x-5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none motion-reduce:transition-none motion-reduce:before:transition-none rtl:checked:before:-translate-x-5"
        />
      </label>
      {filters.past ? <input type="hidden" name="past" value="1" /> : null}
      {filters.forYou ? <input type="hidden" name="view" value="for-you" /> : null}
    </div>
  );
}
