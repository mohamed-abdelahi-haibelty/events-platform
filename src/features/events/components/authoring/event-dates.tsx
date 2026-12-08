"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { DateField } from "@/components/date-field";

import type { Locale } from "@/lib/config";

import { DateTimeField, SwitchField, TimeField } from "./editor-fields";
import type { StepFormApi } from "./step-form";

export type DatesValue = { startDate: string; startTime: string; endDate: string; endTime: string };

/**
 * When the event takes place: a one-day event is a date with a start and an end time;
 * "Sur plusieurs jours" adds the end date. The end date of a one-day event is posted as
 * its start date. `onChange` runs after any of the four values changed.
 */
export function EventDateFields({
  form,
  initial,
  onMultiDayChange,
}: {
  form: StepFormApi;
  initial: DatesValue;
  onMultiDayChange?: (multiDay: boolean) => void;
}) {
  const t = useTranslations("eventEditor.schedule");
  const tEditor = useTranslations("eventEditor");
  const locale = useLocale() as Locale;
  const [multiDay, setMultiDay] = useState(
    Boolean(initial.endDate) && initial.endDate !== initial.startDate,
  );
  const [startDate, setStartDate] = useState(initial.startDate);
  const endDate = form.controlProps("endDate");
  const year = new Date().getFullYear();
  return (
    <div
      className="flex flex-col gap-4"
      onChange={(event) => {
        const target = event.target as HTMLInputElement;
        if (target.name === "startDate") setStartDate(target.value);
      }}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <DateTimeField
          form={form}
          dateName="startDate"
          timeName="startTime"
          label={multiDay ? t("start") : t("when")}
          date={initial.startDate}
          time={initial.startTime}
        />
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-small font-semibold">
            {multiDay ? t("end") : t("endTime")}
          </legend>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {multiDay ? (
              <div className="min-w-0">
                <label htmlFor={endDate.id} className="sr-only">
                  {tEditor("date")}
                </label>
                <DateField
                  id={endDate.id}
                  name="endDate"
                  defaultValue={initial.endDate}
                  locale={locale}
                  placeholder={tEditor("chooseDate")}
                  controlProps={endDate}
                  yearRange={{ from: year - 1, to: year + 3 }}
                />
              </div>
            ) : (
              <input type="hidden" name="endDate" value={startDate} />
            )}
            <TimeField
              form={form}
              name="endTime"
              label={tEditor("timeOf", { label: t("end") })}
              defaultValue={initial.endTime}
            />
          </div>
          {["endDate", "endTime"].map((name) => (
            <p
              key={name}
              {...form.errorProps(name)}
              className="mt-1 text-small text-destructive empty:hidden"
            >
              {form.fieldError(name)}
            </p>
          ))}
        </fieldset>
      </div>
      <SwitchField
        name="multiDay"
        label={t("multiDay")}
        hint={t("multiDayHint")}
        checked={multiDay}
        onCheckedChange={(value) => {
          setMultiDay(value);
          onMultiDayChange?.(value);
          form.changed();
        }}
      />
    </div>
  );
}
