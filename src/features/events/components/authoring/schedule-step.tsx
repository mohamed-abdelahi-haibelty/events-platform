"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { formatDateLabel } from "@/components/date-field";
import { FormField } from "@/components/forms/form-field";
import { FormSelect } from "@/components/form-select";
import { Input } from "@/components/ui/input";
import { EVENT_AUTHORING, type Locale } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { buildEventDays } from "../../lib/days";
import { localParts } from "../../lib/local-time";
import { eventRange, scheduleStepSchema } from "../../schemas";
import type { Option } from "./basics-step";
import { DateTimeField, SwitchField } from "./editor-fields";
import { StepForm } from "./step-form";

type Range = {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  timezone: string;
};
/** A day as edited: empty hours mean the event's daily hours. */
export type DayValue = { date: string; label: string; start: string; end: string };

/** The day entries for the dates in the form, or none while the dates are incomplete. */
function daysFor(range: Range) {
  const bounds = eventRange(range);
  if (!bounds) return [];
  const built = buildEventDays(
    bounds.startsAt,
    bounds.endsAt,
    range.timezone,
    [],
    EVENT_AUTHORING.maxDays,
  );
  if (!built.ok) return [];
  return built.days.map((day) => ({
    date: day.dayDate,
    start: localParts(day.startsAt, range.timezone).time,
    end: localParts(day.endsAt, range.timezone).time,
  }));
}

/** Step 2: start and end in the event's time zone, one entry per day (O11), and the place. */
export function ScheduleStep({
  eventId,
  autosave,
  action,
  initial,
  cities,
  timezones,
}: {
  eventId: string;
  autosave: boolean;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  initial: Range & {
    days: DayValue[];
    isOnline: boolean;
    cityId: string | null;
    venueName: string;
    venueAddress: string;
    latitude: string;
    longitude: string;
  };
  cities: Option[];
  timezones: string[];
}) {
  const t = useTranslations("eventEditor.schedule");
  const locale = useLocale() as Locale;
  const [range, setRange] = useState<Range>(initial);
  const [online, setOnline] = useState(initial.isOnline);
  const anchor = useRef<HTMLDivElement>(null);
  const edited = new Map(initial.days.map((day) => [day.date, day]));
  const days = daysFor(range);

  function readRange() {
    const form = anchor.current?.closest("form");
    if (!form) return;
    const data = new FormData(form);
    const text = (name: keyof Range) => String(data.get(name) ?? "");
    setRange({
      startDate: text("startDate"),
      startTime: text("startTime"),
      endDate: text("endDate"),
      endTime: text("endTime"),
      timezone: text("timezone"),
    });
  }

  return (
    <StepForm
      step="schedule"
      eventId={eventId}
      autosave={autosave}
      schema={scheduleStepSchema}
      action={action}
    >
      {(form) => (
        <>
          <div ref={anchor} onChange={readRange} className="grid gap-4 lg:grid-cols-2">
            <DateTimeField
              form={form}
              dateName="startDate"
              timeName="startTime"
              label={t("start")}
              date={initial.startDate}
              time={initial.startTime}
            />
            <DateTimeField
              form={form}
              dateName="endDate"
              timeName="endTime"
              label={t("end")}
              date={initial.endDate}
              time={initial.endTime}
            />
            <FormField
              form={form}
              name="timezone"
              label={t("timezone")}
              hint={t("timezoneHint")}
              className="lg:col-span-2"
            >
              <FormSelect
                control={form.controlProps("timezone")}
                options={timezones.map((zone) => ({
                  value: zone,
                  label: zone.replaceAll("_", " "),
                }))}
                defaultValue={initial.timezone}
                onValueChange={() => {
                  form.changed();
                  // The hidden input holds the new zone once the select has rendered.
                  setTimeout(readRange);
                }}
                required
              />
            </FormField>
          </div>

          <section aria-labelledby={`${eventId}-days`} className="flex flex-col gap-2">
            <h2 id={`${eventId}-days`} className="font-display text-h3">
              {t("days", { count: days.length })}
            </h2>
            <p className="text-small text-muted-foreground">{t("daysHint")}</p>
            <ol className="flex flex-col divide-y divide-border rounded-md bg-muted px-3">
              {days.map((day, index) => {
                const saved = edited.get(day.date);
                const field = (part: string) => `days.${index}.${part}`;
                return (
                  <li key={day.date} className="flex flex-col gap-2 py-3">
                    <input type="hidden" name={field("date")} value={day.date} />
                    <p className="flex flex-wrap items-baseline gap-x-2 text-small font-semibold">
                      {t("day", {
                        index: index + 1,
                        date: formatDateLabel(day.date, locale) ?? day.date,
                      })}
                      <span className="font-normal text-muted-foreground" dir="ltr">
                        {t("defaultHours", { start: day.start, end: day.end })}
                      </span>
                    </p>
                    <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                      <FormField
                        form={form}
                        name={field("label")}
                        label={t("dayLabel")}
                        className="col-span-2 min-w-0 lg:col-span-1"
                      >
                        <Input
                          {...form.controlProps(field("label"))}
                          defaultValue={saved?.label ?? ""}
                          maxLength={EVENT_AUTHORING.dayLabelMaxLength}
                        />
                      </FormField>
                      <FormField form={form} name={field("start")} label={t("dayStart")}>
                        <Input
                          {...form.controlProps(field("start"))}
                          type="time"
                          dir="ltr"
                          defaultValue={saved?.start ?? ""}
                        />
                      </FormField>
                      <FormField form={form} name={field("end")} label={t("dayEnd")}>
                        <Input
                          {...form.controlProps(field("end"))}
                          type="time"
                          dir="ltr"
                          defaultValue={saved?.end ?? ""}
                        />
                      </FormField>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          <SwitchField
            name="isOnline"
            label={t("online")}
            hint={t("onlineHint")}
            checked={online}
            onCheckedChange={(value) => {
              setOnline(value);
              form.changed();
            }}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <FormField form={form} name="cityId" label={t("city")}>
              <FormSelect
                control={form.controlProps("cityId")}
                options={cities.map((entry) => ({ value: entry.id, label: entry.label }))}
                defaultValue={initial.cityId}
                placeholder={t("chooseCity")}
                onValueChange={form.changed}
              />
            </FormField>
            <FormField
              form={form}
              name="venueName"
              label={online ? t("venueOptional") : t("venue")}
            >
              <Input
                {...form.controlProps("venueName")}
                defaultValue={initial.venueName}
                maxLength={EVENT_AUTHORING.venueMaxLength}
              />
            </FormField>
            <FormField
              form={form}
              name="venueAddress"
              label={t("address")}
              className="min-w-0 lg:col-span-2"
            >
              <Input
                {...form.controlProps("venueAddress")}
                defaultValue={initial.venueAddress}
                autoComplete="street-address"
                maxLength={EVENT_AUTHORING.addressMaxLength}
              />
            </FormField>
            <FormField
              form={form}
              name="latitude"
              label={t("latitude")}
              hint={t("coordinatesHint")}
            >
              <Input
                {...form.controlProps("latitude")}
                inputMode="decimal"
                dir="ltr"
                defaultValue={initial.latitude}
              />
            </FormField>
            <FormField form={form} name="longitude" label={t("longitude")}>
              <Input
                {...form.controlProps("longitude")}
                inputMode="decimal"
                dir="ltr"
                defaultValue={initial.longitude}
              />
            </FormField>
          </div>
        </>
      )}
    </StepForm>
  );
}
