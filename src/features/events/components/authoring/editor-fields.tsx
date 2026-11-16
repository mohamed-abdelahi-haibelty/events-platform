"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";

import { DateField } from "@/components/date-field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { Locale } from "@/lib/config";

import type { StepFormApi } from "./step-form";

/** A local date (picker) and time, side by side, each with its own error. */
export function DateTimeField({
  form,
  dateName,
  timeName,
  label,
  hint,
  date,
  time,
}: {
  form: StepFormApi;
  dateName: string;
  timeName: string;
  label: string;
  hint?: string;
  date: string;
  time: string;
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
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2">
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
        <div className="min-w-0">
          <label {...form.labelProps(timeName)} className="sr-only">
            {t("time")}
          </label>
          <Input {...form.controlProps(timeName)} type="time" dir="ltr" defaultValue={time} />
        </div>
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
