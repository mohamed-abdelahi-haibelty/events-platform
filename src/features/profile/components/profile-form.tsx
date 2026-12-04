"use client";
import { useLocale } from "next-intl";
import { type ReactNode, useState } from "react";
import { DateField } from "@/components/date-field";
import { FormSelect } from "@/components/form-select";
import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { track } from "@/lib/analytics/track";
import type { Locale } from "@/lib/config";
import { cn } from "@/lib/utils";
import type { SafeAction } from "@/lib/safe-action";
import { PROFILE_AGE, profileSchema } from "../schemas";

export type ProfileFormLabels = Record<
  | "firstName"
  | "lastName"
  | "birthDate"
  | "phone"
  | "cityId"
  | "email"
  | "chooseCity"
  | "chooseDate"
  | "submit"
  | "pending"
  | "saved",
  string
>;
export type ProfileInitial = {
  firstName: string | null;
  lastName: string | null;
  birthDate: string | null;
  phone: string | null;
  cityId: string | null;
  email: string;
};
export type Choice = { id: string; label: string };
type EditableField = Exclude<keyof ProfileInitial, "email">;
export function ProfileForm({
  initial,
  cities,
  labels,
  action,
  destination,
  fields,
  savedEvent,
  columns,
  header,
  note,
}: {
  initial: ProfileInitial;
  cities: Choice[];
  labels: ProfileFormLabels;
  action: SafeAction<{ firstCompletion: boolean }>;
  destination?: string;
  /** Only these fields (completing a profile in passing); the others are sent unchanged. */
  fields?: readonly EditableField[];
  /** Tracked once the profile is saved. */
  savedEvent?: "registration_profile_completed";
  /**
   * From `lg`, the fields sit two by two (the welcome screen's wide column) or three by
   * three (the profile page: names and birth date, then phone, email and city).
   */
  columns?: 2 | 3;
  /** Desktop-only heading row of the tile (the caller hides it below `lg`). */
  header?: ReactNode;
  /** Desktop-only note beside the save button (the caller hides it below `lg`). */
  note?: ReactNode;
}) {
  const locale = useLocale() as Locale;
  const [saved, setSaved] = useState(false);
  const thisYear = new Date().getFullYear();
  const form = useActionForm({
    schema: profileSchema,
    action,
    onSuccess: () => {
      if (savedEvent) track(savedEvent, {});
      if (destination) window.location.assign(destination);
      else setSaved(true);
    },
  });
  const shows = (name: EditableField) => !fields || fields.includes(name);
  const hidden = (name: EditableField) =>
    shows(name) ? null : <input key={name} type="hidden" name={name} value={initial[name] ?? ""} />;
  const names = (["firstName", "lastName"] as const).filter(shows);
  const wide = columns === 2 ? "lg:col-span-2" : columns === 3 ? "lg:order-3 lg:col-span-3" : "";
  return (
    <form
      {...form.formProps}
      className={cn(
        "flex flex-col gap-4 rounded-md bg-card p-4 lg:p-6",
        columns === 2 && "lg:grid lg:grid-cols-2 lg:gap-x-4 lg:rounded-xl",
        columns === 3 && "lg:grid lg:grid-cols-3 lg:gap-x-3.5 lg:rounded-lg lg:p-5.5",
      )}
    >
      {header}
      {(["firstName", "lastName", "birthDate", "phone", "cityId"] as const).map(hidden)}
      <div
        className={cn(names.length ? "grid grid-cols-2 gap-3" : "hidden", columns && "lg:contents")}
      >
        {names.map((name) => (
          <div key={name} className="min-w-0">
            <label {...form.labelProps(name)} className="mb-1.5 block text-small font-semibold">
              {labels[name]}
            </label>
            <Input
              {...form.controlProps(name)}
              defaultValue={initial[name] ?? ""}
              autoComplete={name === "firstName" ? "given-name" : "family-name"}
              maxLength={80}
              required
            />
            <p {...form.errorProps(name)} className="mt-1 text-small text-destructive">
              {form.fieldError(name)}
            </p>
          </div>
        ))}
      </div>
      {shows("birthDate") ? (
        <div>
          <label
            {...form.labelProps("birthDate")}
            className="mb-1.5 block text-small font-semibold"
          >
            {labels.birthDate}
          </label>
          <DateField
            id={form.controlProps("birthDate").id}
            name="birthDate"
            controlProps={form.controlProps("birthDate")}
            defaultValue={initial.birthDate ?? ""}
            locale={locale}
            placeholder={labels.chooseDate}
            // Ages the profile accepts: 13 to 120 years.
            yearRange={{ from: thisYear - PROFILE_AGE.max, to: thisYear - PROFILE_AGE.min }}
          />
          <p {...form.errorProps("birthDate")} className="mt-1 text-small text-destructive">
            {form.fieldError("birthDate")}
          </p>
        </div>
      ) : null}
      {shows("phone") ? (
        <div>
          <label {...form.labelProps("phone")} className="mb-1.5 block text-small font-semibold">
            {labels.phone}
          </label>
          <Input
            {...form.controlProps("phone")}
            type="tel"
            dir="ltr"
            autoComplete="tel"
            defaultValue={initial.phone ?? ""}
            required
          />
          <p {...form.errorProps("phone")} className="mt-1 text-small text-destructive">
            {form.fieldError("phone")}
          </p>
        </div>
      ) : null}
      {shows("cityId") ? (
        <div className={cn(columns === 3 && "lg:order-2")}>
          <label {...form.labelProps("cityId")} className="mb-1.5 block text-small font-semibold">
            {labels.cityId}
          </label>
          <FormSelect
            control={form.controlProps("cityId")}
            options={cities.map((city) => ({ value: city.id, label: city.label }))}
            defaultValue={initial.cityId}
            placeholder={labels.chooseCity}
            required
          />
          <p {...form.errorProps("cityId")} className="mt-1 text-small text-destructive">
            {form.fieldError("cityId")}
          </p>
        </div>
      ) : null}
      {fields ? null : (
        <div className={cn(columns === 3 && "lg:order-1")}>
          <label {...form.labelProps("email")} className="mb-1.5 block text-small font-semibold">
            {labels.email}
          </label>
          <Input
            {...form.controlProps("email")}
            type="email"
            dir="ltr"
            value={initial.email}
            readOnly
            autoComplete="email"
          />
        </div>
      )}
      <FormAlert message={form.formError} className={cn(wide)} />
      <p role="status" className={cn("text-small text-success empty:hidden", wide)}>
        {saved ? labels.saved : null}
      </p>
      <div
        className={cn(
          "contents",
          columns === 3 && "lg:order-3 lg:col-span-3 lg:flex lg:items-center lg:gap-4",
        )}
      >
        {note}
        <Button
          {...form.submitProps}
          width="full"
          className={cn(
            columns === 2 && "lg:col-span-2 lg:w-fit lg:justify-self-end lg:px-8",
            columns === 3 && "lg:ms-auto lg:w-fit",
          )}
        >
          {form.pending ? labels.pending : labels.submit}
        </Button>
      </div>
    </form>
  );
}
