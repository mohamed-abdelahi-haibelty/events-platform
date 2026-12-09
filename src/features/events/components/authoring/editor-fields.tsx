"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { DateField } from "@/components/date-field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { Locale } from "@/lib/config";

import type { StepFormApi } from "./step-form";

const pad = (value: number) => String(value).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, hour) => pad(hour));
/** Five-minute steps; a saved time on another minute keeps its own. */
const MINUTES = Array.from({ length: 12 }, (_, step) => pad(step * 5));
const NONE = "none";

/**
 * A time (`HH:MM`) picked like the date beside it: hours and minutes in two shadcn
 * selects, posted through one hidden input under `name`. `optional` adds "--" to clear
 * it. Browser tests reach the parts by `data-time-part`.
 */
export function TimeField({
  form,
  name,
  label,
  defaultValue,
  optional = false,
  showLabel = false,
  onValueChange,
  partLabel = label,
}: {
  form: StepFormApi;
  name: string;
  label: string;
  /** Names the hour and minute selects ("Fin : heures"); the group label by default. */
  partLabel?: string;
  defaultValue: string;
  optional?: boolean;
  /** Runs with the new `HH:MM` (or "") after the organizer picks an hour or minutes. */
  onValueChange?: ((value: string) => void) | undefined;
  /** Shows the label above (alone); beside a date the legend names both. */
  showLabel?: boolean;
}) {
  const t = useTranslations("eventEditor");
  const [hour, setHour] = useState(defaultValue.slice(0, 2));
  const [minute, setMinute] = useState(defaultValue.slice(3, 5));
  const control = form.controlProps(name);
  const { id } = control;
  const wiring = {
    "data-field": control["data-field"],
    "aria-invalid": control["aria-invalid"],
    "aria-describedby": control["aria-describedby"],
  };
  const value = hour ? `${hour}:${minute || "00"}` : "";
  const minutes = minute && !MINUTES.includes(minute) ? [...MINUTES, minute].sort() : MINUTES;
  const hourItems = [
    ...(optional ? [{ value: NONE, label: "--" }] : []),
    ...HOURS.map((entry) => ({ value: entry, label: entry })),
  ];
  const minuteItems = minutes.map((entry) => ({ value: entry, label: entry }));
  return (
    <div role="group" aria-labelledby={`${id}-label`} className="min-w-0">
      <span
        id={`${id}-label`}
        className={showLabel ? "mb-1.5 block text-small font-semibold" : "sr-only"}
      >
        {label}
      </span>
      <input type="hidden" name={name} value={value} />
      <div className="flex items-center gap-1" dir="ltr">
        <Select
          items={hourItems}
          value={hour || null}
          onValueChange={(next) => {
            const chosen = next === NONE || next === null ? "" : String(next);
            setHour(chosen);
            if (!chosen) setMinute("");
            onValueChange?.(chosen ? `${chosen}:${minute || "00"}` : "");
            form.changed();
          }}
        >
          <SelectTrigger
            id={id}
            data-time-part="hour"
            aria-label={t("hours", { label: partLabel })}
            className="w-full min-w-0 gap-1 px-3"
            {...wiring}
          >
            <SelectValue placeholder={t("noTime")} />
          </SelectTrigger>
          <SelectContent>
            {hourItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span aria-hidden className="font-semibold">
          :
        </span>
        <Select
          items={minuteItems}
          value={hour ? minute || "00" : null}
          disabled={!hour}
          onValueChange={(next) => {
            const chosen = next === null ? "" : String(next);
            setMinute(chosen);
            onValueChange?.(`${hour}:${chosen || "00"}`);
            form.changed();
          }}
        >
          <SelectTrigger
            data-time-part="minute"
            aria-label={t("minutes", { label: partLabel })}
            className="w-full min-w-0 gap-1 px-3"
          >
            <SelectValue placeholder={t("noTime")} />
          </SelectTrigger>
          <SelectContent>
            {minuteItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

/** A local date (picker) and time, side by side, each with its own error. */
export function DateTimeField({
  form,
  dateName,
  timeName,
  label,
  hint,
  date,
  time,
  optionalTime = false,
  onTimeChange,
  timeLabel = label,
}: {
  form: StepFormApi;
  dateName: string;
  timeName: string;
  label: string;
  /** What the time is, when the legend says more ("Date et début" → "Début"). */
  timeLabel?: string;
  hint?: string;
  date: string;
  time: string;
  /** The date and time may both stay empty (registration opening and closing). */
  optionalTime?: boolean;
  onTimeChange?: (value: string) => void;
}) {
  const t = useTranslations("eventEditor");
  const locale = useLocale() as Locale;
  const dateControl = form.controlProps(dateName);
  // Events are planned ahead; a saved date may also be earlier than this year.
  const year = new Date().getFullYear();
  const saved = Number(date.slice(0, 4)) || year;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-small font-semibold">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <label htmlFor={dateControl.id} className="sr-only">
            {t("date")}
          </label>
          <DateField
            id={dateControl.id}
            name={dateName}
            defaultValue={date}
            locale={locale}
            placeholder={t("chooseDate")}
            controlProps={dateControl}
            yearRange={{ from: Math.min(saved, year), to: Math.max(saved, year) + 3 }}
          />
        </div>
        <TimeField
          form={form}
          name={timeName}
          label={t("timeOf", { label: timeLabel })}
          partLabel={timeLabel}
          defaultValue={time}
          optional={optionalTime}
          onValueChange={onTimeChange}
        />
      </div>
      {hint ? <p className="mt-1 text-small text-muted-foreground">{hint}</p> : null}
      {[dateName, timeName].map((name) => (
        <p
          key={name}
          {...form.errorProps(name)}
          className="mt-1 text-small text-destructive empty:hidden"
        >
          {form.fieldError(name)}
        </p>
      ))}
    </fieldset>
  );
}

/**
 * A labelled switch (title 14/600, hint 12 muted). Its value is posted through a hidden
 * input as "true"/"false", which the step schemas read as a boolean.
 */
export function SwitchField({
  name,
  label,
  hint,
  checked,
  disabled,
  onCheckedChange,
}: {
  name: string;
  label: string;
  hint?: string | undefined;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center justify-between gap-3">
      <label htmlFor={id} className="flex flex-col">
        <span className="text-small font-semibold">{label}</span>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </label>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled ?? false}
        onCheckedChange={(value) => onCheckedChange(value)}
      />
      <input type="hidden" name={name} value={String(checked)} />
    </div>
  );
}
