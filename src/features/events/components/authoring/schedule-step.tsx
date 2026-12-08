"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { formatDateLabel } from "@/components/date-field";
import { FormField } from "@/components/forms/form-field";
import { FormSelect } from "@/components/form-select";
import { Input } from "@/components/ui/input";
import { DEFAULT_TIME_ZONE, EVENT_AUTHORING, type Locale } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";

import { buildEventDays } from "../../lib/days";
import { localParts } from "../../lib/local-time";
import { eventRange, scheduleStepSchema } from "../../schemas";
import type { Option } from "./basics-step";
import { SwitchField, TimeField } from "./editor-fields";
import { EventDateFields, type DatesValue } from "./event-dates";
import { StepForm } from "./step-form";

type Range = DatesValue & { timezone: string };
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

/**
 * Step 2: when (one day, or several with an optional entry per day, O11) and where.
 * Times are the event's time zone (Nouakchott unless saved otherwise); the position on
 * a map is optional, pasted as a link or coordinates.
 */
export function ScheduleSection({
  eventId,
  action,
  initial,
  cities,
}: {
  eventId: string;
  action: SafeAction<{ eventId: string; savedAt: string }>;
  initial: Range & {
    days: DayValue[];
    isOnline: boolean;
    cityId: string | null;
    venueName: string;
    venueAddress: string;
    mapLocation: string;
  };
  cities: Option[];
}) {
  const t = useTranslations("eventEditor.schedule");
  const locale = useLocale() as Locale;
  const [range, setRange] = useState<Range>(initial);
  const [multiDay, setMultiDay] = useState(initial.startDate !== initial.endDate);
  const [online, setOnline] = useState(initial.isOnline);
  const anchor = useRef<HTMLDivElement>(null);
  const edited = new Map(initial.days.map((day) => [day.date, day]));
  const days = multiDay ? daysFor(range) : [];

  function readRange() {
    const form = anchor.current?.closest("form");
    if (!form) return;
    const data = new FormData(form);
    const text = (name: keyof DatesValue) => String(data.get(name) ?? "");
    setRange({
      startDate: text("startDate"),
      startTime: text("startTime"),
      endDate: text("endDate"),
      endTime: text("endTime"),
      timezone: initial.timezone,
    });
  }

  return (
    <StepForm step="schedule" eventId={eventId} schema={scheduleStepSchema} action={action}>
      {(form) => (
        <>
          <input type="hidden" name="timezone" value={initial.timezone} />
          <div ref={anchor} onChange={() => setTimeout(readRange)}>
            <EventDateFields
              form={form}
              initial={initial}
              onMultiDayChange={(value) => {
                setMultiDay(value);
                setTimeout(readRange);
              }}
            />
          </div>
          <p className="text-small text-muted-foreground">
            {initial.timezone === DEFAULT_TIME_ZONE
              ? t("timesLocal")
              : t("timesZone", { zone: initial.timezone.replaceAll("_", " ") })}
          </p>

          {days.length > 1 ? (
            <section aria-labelledby={`${eventId}-days`} className="flex flex-col gap-2">
              <h2 id={`${eventId}-days`} className="font-display text-h3">
                {t("days", { count: days.length })}
              </h2>
              <p className="text-small text-muted-foreground">{t("daysHint")}</p>
              <ol className="flex flex-col divide-y divide-border rounded-md border border-border px-3">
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
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                        <FormField
                          form={form}
                          name={field("label")}
                          label={t("dayLabel")}
                          className="min-w-0 sm:col-span-2 lg:col-span-1"
                        >
                          <Input
                            {...form.controlProps(field("label"))}
                            defaultValue={saved?.label ?? ""}
                            placeholder={t("dayLabelExample", { index: index + 1 })}
                            maxLength={EVENT_AUTHORING.dayLabelMaxLength}
                          />
                        </FormField>
                        {(["start", "end"] as const).map((part) => (
                          <div key={part} className="min-w-0">
                            <TimeField
                              form={form}
                              name={field(part)}
                              label={part === "start" ? t("dayStart") : t("dayEnd")}
                              defaultValue={saved?.[part] ?? ""}
                              optional
                              showLabel
                            />
                            <p
                              {...form.errorProps(field(part))}
                              className="mt-1 text-small text-destructive empty:hidden"
                            >
                              {form.fieldError(field(part))}
                            </p>
                          </div>
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ) : null}

          <h2 className="font-display text-h3">{t("place")}</h2>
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
                placeholder={t("venueExample")}
                maxLength={EVENT_AUTHORING.venueMaxLength}
              />
            </FormField>
            <FormField
              form={form}
              name="venueAddress"
              label={t("address")}
              hint={t("addressHint")}
              className="min-w-0 lg:col-span-2"
            >
              <Input
                {...form.controlProps("venueAddress")}
                defaultValue={initial.venueAddress}
                placeholder={t("addressExample")}
                autoComplete="street-address"
                maxLength={EVENT_AUTHORING.addressMaxLength}
              />
            </FormField>
            <FormField
              form={form}
              name="mapLocation"
              label={t("mapLocation")}
              hint={t("mapLocationHint")}
              className="min-w-0 lg:col-span-2"
            >
              <Input
                {...form.controlProps("mapLocation")}
                dir="ltr"
                inputMode="url"
                defaultValue={initial.mapLocation}
                placeholder={t("mapLocationExample")}
              />
            </FormField>
          </div>
        </>
      )}
    </StepForm>
  );
}
