"use client";

import { CalendarIcon, XIcon } from "lucide-react";
import { lazy, Suspense, useRef, useState, useSyncExternalStore } from "react";

import { RTL_LOCALES, type Locale } from "@/lib/config";

/** Same look for the native input, the trigger and the picker, so swaps do not shift. */
export const DATE_FIELD_CLASS =
  "flex h-11 w-full items-center gap-2 rounded-sm bg-input px-3 text-start text-small font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-invalid:ring-2 aria-invalid:ring-destructive";

// The picker (popover, calendar grid, class helpers) is fetched on the first tap only,
// so it never weighs on a public page's load.
const loadPicker = () => import("./date-picker");
const DatePicker = lazy(loadPicker);

const subscribeNever = () => () => undefined;

/** "14 nov. 2026" for an ISO date, read as a calendar date (no time zone shift). */
export function formatDateLabel(value: string, locale: Locale) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  return new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(Date.UTC(year, month - 1, day));
}

export function DateFieldLabel({
  value,
  locale,
  placeholder,
}: {
  value: string;
  locale: Locale;
  placeholder: string;
}) {
  const label = value ? formatDateLabel(value, locale) : null;
  return (
    <>
      <CalendarIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className={label ? "truncate" : "truncate text-muted-foreground"}>
        {label ?? placeholder}
      </span>
    </>
  );
}

/** Sets a native input's value the way typing does, so React and form handlers notice. */
export function setNativeValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/** The visible way to empty an optional date, at the end of the field. */
export function ClearDateButton({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={label}
      title={label}
      className="absolute end-0 top-0 grid size-11 place-items-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <XIcon aria-hidden className="size-4" />
    </button>
  );
}

/** What `useActionForm().controlProps` adds besides `id` and `name`. */
export type DateFieldControlProps = {
  "data-field"?: string | undefined;
  "aria-invalid"?: boolean | undefined;
  "aria-describedby"?: string | undefined;
};

/** Years the calendar's month/year dropdowns offer (for far-away dates such as birth dates). */
export type DateFieldYearRange = { from: number; to: number };

type Props = {
  /** Labels point at this id (`<label htmlFor>`). */
  id: string;
  /** Form field name; the value is an ISO date (`YYYY-MM-DD`) or empty. */
  name: string;
  defaultValue?: string;
  locale: Locale;
  /** Trigger text while no date is chosen. */
  placeholder: string;
  /** Error wiring from a form hook, put on the focusable control. */
  controlProps?: DateFieldControlProps;
  /** Shows month and year dropdowns limited to these years instead of month arrows. */
  yearRange?: DateFieldYearRange;
  /** The first day that can be chosen (ISO), e.g. the start of a period for its end. */
  min?: string | undefined;
  /** The last day that can be chosen (ISO), e.g. today for a payment already received. */
  max?: string | undefined;
  /** Offers a button that empties the field, with this accessible name. */
  clearLabel?: string;
};

/**
 * The project's date field: the shadcn date picker. Before hydration (and without
 * JavaScript) it is a native date input with the same name, so GET forms keep working.
 * The picker writes to a hidden native date input and fires `input`/`change` on it,
 * so form-level change handlers see a date field changing either way.
 */
export function DateField({
  id,
  name,
  defaultValue = "",
  locale,
  placeholder,
  yearRange,
  min,
  max,
  clearLabel,
  controlProps: wiring,
}: Props) {
  const hiddenInput = useRef<HTMLInputElement>(null);
  // Only the error wiring goes on the control; `id` and `name` are set explicitly.
  const controlProps = wiring && {
    "data-field": wiring["data-field"],
    "aria-invalid": wiring["aria-invalid"],
    "aria-describedby": wiring["aria-describedby"],
  };
  const [value, setValue] = useState(defaultValue);
  const [wanted, setWanted] = useState(false);
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  if (!hydrated)
    return (
      <input
        id={id}
        type="date"
        name={name}
        value={value}
        min={min}
        max={max}
        onChange={(event) => setValue(event.target.value)}
        className={DATE_FIELD_CLASS}
        {...controlProps}
      />
    );
  const trigger = (
    <div className="relative">
      <input
        ref={hiddenInput}
        type="date"
        name={name}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        hidden
      />
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        onPointerEnter={() => void loadPicker()}
        onFocus={() => void loadPicker()}
        onClick={() => setWanted(true)}
        className={DATE_FIELD_CLASS}
        {...controlProps}
      >
        <DateFieldLabel value={value} locale={locale} placeholder={placeholder} />
      </button>
      {clearLabel && value ? (
        <ClearDateButton
          label={clearLabel}
          onClear={() => {
            if (hiddenInput.current) setNativeValue(hiddenInput.current, "");
            document.getElementById(id)?.focus();
          }}
        />
      ) : null}
    </div>
  );
  if (!wanted) return trigger;
  return (
    <Suspense fallback={trigger}>
      <DatePicker
        id={id}
        name={name}
        value={value}
        onValueChange={setValue}
        locale={locale}
        dir={RTL_LOCALES.includes(locale) ? "rtl" : "ltr"}
        placeholder={placeholder}
        {...(controlProps ? { controlProps } : {})}
        {...(yearRange ? { yearRange } : {})}
        {...(min ? { min } : {})}
        {...(max ? { max } : {})}
        {...(clearLabel ? { clearLabel } : {})}
      />
    </Suspense>
  );
}
