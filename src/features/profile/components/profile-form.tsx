"use client";
import { useLocale } from "next-intl";
import { useState } from "react";
import { DateField } from "@/components/date-field";
import { FormSelect } from "@/components/form-select";
import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/lib/config";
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
export function ProfileForm({
  initial,
  cities,
  labels,
  action,
  destination,
}: {
  initial: ProfileInitial;
  cities: Choice[];
  labels: ProfileFormLabels;
  action: SafeAction<{ firstCompletion: boolean }>;
  destination?: string;
}) {
  const locale = useLocale() as Locale;
  const [saved, setSaved] = useState(false);
  const thisYear = new Date().getFullYear();
  const form = useActionForm({
    schema: profileSchema,
    action,
    onSuccess: () => {
      if (destination) window.location.assign(destination);
      else setSaved(true);
    },
  });
  return (
    <form {...form.formProps} className="flex flex-col gap-4 rounded-md bg-card p-4 lg:p-6">
      <div className="grid grid-cols-2 gap-3">
        {(["firstName", "lastName"] as const).map((name) => (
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
      <div>
        <label {...form.labelProps("birthDate")} className="mb-1.5 block text-small font-semibold">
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
      <div>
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
      <div>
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
      <FormAlert message={form.formError} />
      <p role="status" className="text-small text-success empty:hidden">
        {saved ? labels.saved : null}
      </p>
      <Button {...form.submitProps} width="full">
        {form.pending ? labels.pending : labels.submit}
      </Button>
    </form>
  );
}
