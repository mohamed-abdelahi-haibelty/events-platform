"use client";

import { TriangleAlertIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { DateField } from "@/components/date-field";

import { EVENT_AUTHORING, type Locale } from "@/lib/config";

import { endTimeAfter, isPastDay } from "../../lib/local-time";

import { DateTimeField, SwitchField, TimeField } from "./editor-fields";
import type { StepFormApi } from "./step-form";

export type DatesValue = { startDate: string; startTime: string; endDate: string; endTime: string };

/**
 * When the event takes place: a one-day event is "Date et début" (a date and its start
 * time) and "Heure de fin";
 * "Sur plusieurs jours" adds the end date. The end date of a one-day event is posted as
 * its start date. `onChange` runs after any of the four values changed.
 *
 * A new event (`guide`) also warns when the start date has passed in its time zone
 * (such an event cannot be sent), and proposes an end time once a one-day event has a
 * start, until the organizer picks one.
 */
export function EventDateFields({
  form,
  initial,
  onMultiDayChange,
  guide,
}: {
  form: StepFormApi;
  initial: DatesValue;
  onMultiDayChange?: (multiDay: boolean) => void;
  /** The new-event guidance, in the event's time zone. */
  guide?: { timezone: string };
}) {
  const t = useTranslations("eventEditor.schedule");
  const tEditor = useTranslations("eventEditor");
  const locale = useLocale() as Locale;
  const [multiDay, setMultiDay] = useState(
    Boolean(initial.endDate) && initial.endDate !== initial.startDate,
  );
  const [startDate, setStartDate] = useState(initial.startDate);
  // The proposed end, until the organizer picks one (the field remounts with it).
  const [endTouched, setEndTouched] = useState(Boolean(initial.endTime));
  const [proposedEnd, setProposedEnd] = useState("");
  const past = guide ? isPastDay(startDate, guide.timezone) : false;
  const proposeEnd = (start: string) => {
    if (!guide || endTouched || multiDay) return;
    setProposedEnd(endTimeAfter(start, EVENT_AUTHORING.proposedLengthMinutes));
  };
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
        <div className="flex min-w-0 flex-col gap-1.5">
          <DateTimeField
            form={form}
            dateName="startDate"
            timeName="startTime"
            label={multiDay ? t("start") : t("when")}
            timeLabel={t("start")}
            date={initial.startDate}
            time={initial.startTime}
            onTimeChange={proposeEnd}
          />
          <p
            aria-live="polite"
            className="flex items-start gap-1.5 text-small font-medium text-pretty text-warning empty:hidden"
          >
            {past ? (
              <>
                <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                {t("pastStart")}
              </>
            ) : null}
          </p>
        </div>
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
              key={proposedEnd}
              form={form}
              name="endTime"
              label={tEditor("timeOf", { label: t("end") })}
              partLabel={t("end")}
              defaultValue={proposedEnd || initial.endTime}
              onValueChange={() => setEndTouched(true)}
            />
          </div>
          <p
            aria-live="polite"
            className="mt-1 text-small text-pretty text-muted-foreground empty:hidden"
          >
            {proposedEnd && !endTouched
              ? t("proposedEnd", { hours: EVENT_AUTHORING.proposedLengthMinutes / 60 })
              : null}
          </p>
          {/* One day: the end date is the start date, whose own error already says it. */}
          {(multiDay || !form.fieldError("startDate") ? ["endDate", "endTime"] : ["endTime"]).map(
            (name) => (
              <p
                key={name}
                {...form.errorProps(name)}
                className="mt-1 text-small text-destructive empty:hidden"
              >
                {form.fieldError(name)}
              </p>
            ),
          )}
        </fieldset>
      </div>
      {guide ? <p className="text-small text-muted-foreground">{tEditor("timesNote")}</p> : null}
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
