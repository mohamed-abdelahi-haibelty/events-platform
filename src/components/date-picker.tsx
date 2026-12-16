"use client";

import { format as formatDate, isValid, parseISO } from "date-fns";
import { useRef, useState } from "react";
import { ar, enUS, fr } from "react-day-picker/locale";

import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Locale } from "@/lib/config";

import {
  ClearDateButton,
  DATE_FIELD_CLASS,
  DateFieldLabel,
  type DateFieldControlProps,
  setNativeValue,
  type DateFieldYearRange,
} from "./date-field";

// Day names and the grid's accessible labels come translated with the picker's locales.
const PICKER_LOCALES = { fr, ar, en: enUS } as const;
const ISO_DATE = "yyyy-MM-dd";

type Props = {
  id: string;
  name: string;
  value: string;
  onValueChange: (value: string) => void;
  locale: Locale;
  dir: "ltr" | "rtl";
  placeholder: string;
  controlProps?: DateFieldControlProps;
  yearRange?: DateFieldYearRange;
  min?: string;
  max?: string;
  clearLabel?: string;
};

/** The shadcn date picker (popover + calendar), loaded by `DateField` on the first tap. */
export default function DatePicker({
  id,
  name,
  value,
  onValueChange,
  locale,
  dir,
  placeholder,
  controlProps,
  yearRange,
  min,
  max,
  clearLabel,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Mounted by the first tap on the field, so it opens straight away.
  const [open, setOpen] = useState(true);
  const parsed = value ? parseISO(value) : undefined;
  const selected = parsed && isValid(parsed) ? parsed : undefined;
  const range = yearRange
    ? {
        captionLayout: "dropdown" as const,
        startMonth: new Date(yearRange.from, 0, 1),
        endMonth: new Date(yearRange.to, 11, 1),
      }
    : null;
  const month = selected ?? range?.endMonth;

  function pick(date: Date | undefined) {
    const next = date ? formatDate(date, ISO_DATE) : "";
    onValueChange(next);
    if (inputRef.current) setNativeValue(inputRef.current, next);
    setOpen(false);
  }
  const first = min ? parseISO(min) : undefined;
  const last = max ? parseISO(max) : undefined;
  const outside = [
    ...(first && isValid(first) ? [{ before: first }] : []),
    ...(last && isValid(last) ? [{ after: last }] : []),
  ];

  return (
    <div className="relative">
      <input ref={inputRef} type="date" name={name} defaultValue={value} hidden />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger id={id} className={DATE_FIELD_CLASS} {...controlProps}>
          <DateFieldLabel value={value} locale={locale} placeholder={placeholder} />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto rounded-md p-1 shadow-popover ring-0">
          <Calendar
            mode="single"
            selected={selected}
            onSelect={pick}
            {...(month ? { defaultMonth: month } : {})}
            {...range}
            {...(outside.length > 0 ? { disabled: outside } : {})}
            locale={PICKER_LOCALES[locale]}
            numerals="latn"
            dir={dir}
            autoFocus
            // 44px day cells (touch targets) without the pill buttons' side padding:
            // seven columns then fit a 360px screen.
            classNames={{ day_button: "px-0 hover:translate-y-0 hover:bg-muted" }}
            className="[--cell-radius:var(--radius-sm)] [--cell-size:--spacing(11)]"
          />
        </PopoverContent>
      </Popover>
      {clearLabel && value ? (
        <ClearDateButton
          label={clearLabel}
          onClear={() => {
            pick(undefined);
            document.getElementById(id)?.focus();
          }}
        />
      ) : null}
    </div>
  );
}
