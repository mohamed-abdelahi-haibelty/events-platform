"use client";

import type { ReactNode } from "react";

import type { useActionForm } from "@/components/forms/use-action-form";
import { fieldControlClasses, Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ORGANIZER } from "@/lib/config";

import { ORGANIZER_TYPES, type OrganizerType } from "../schemas";

type Form = ReturnType<typeof useActionForm<unknown>>;

export type ProfileFieldLabels = {
  name: string;
  organizationType: string;
  chooseType: string;
  types: Record<OrganizerType, string>;
  city: string;
  chooseCity: string;
  description: string;
  descriptionHint: string;
  website: string;
  websiteHint: string;
  contactEmail: string;
  contactPhone: string;
  contactHint: string;
};
export type ProfileFieldValues = {
  name: string;
  organizationType: OrganizerType | null;
  cityId: string | null;
  description: string | null;
  websiteUrl: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
};

/** Label, control, optional hint and the error linked to the control. */
export function Field({
  form,
  name,
  label,
  hint,
  children,
}: {
  form: Form;
  name: string;
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label {...form.labelProps(name)} className="mb-1.5 block text-small font-semibold">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-small text-muted-foreground">{hint}</p> : null}
      <p {...form.errorProps(name)} className="mt-1 text-small text-destructive empty:hidden">
        {form.fieldError(name)}
      </p>
    </div>
  );
}

/** Name, type, city, description and website: shared by the application and settings. */
export function OrganisationFields({
  form,
  labels,
  initial,
  cities,
}: {
  form: Form;
  labels: ProfileFieldLabels;
  initial: ProfileFieldValues | null;
  cities: { id: string; label: string }[];
}) {
  return (
    <>
      <Field form={form} name="name" label={labels.name}>
        <Input
          {...form.controlProps("name")}
          defaultValue={initial?.name ?? ""}
          autoComplete="organization"
          maxLength={ORGANIZER.nameMaxLength}
          required
        />
      </Field>
      <div className="grid gap-4 lg:grid-cols-2">
        <Field form={form} name="organizationType" label={labels.organizationType}>
          <select
            {...form.controlProps("organizationType")}
            defaultValue={initial?.organizationType ?? ""}
            className={`${fieldControlClasses} h-12`}
            required
          >
            <option value="">{labels.chooseType}</option>
            {ORGANIZER_TYPES.map((type) => (
              <option key={type} value={type}>
                {labels.types[type]}
              </option>
            ))}
          </select>
        </Field>
        <Field form={form} name="cityId" label={labels.city}>
          <select
            {...form.controlProps("cityId")}
            defaultValue={initial?.cityId ?? ""}
            className={`${fieldControlClasses} h-12`}
            required
          >
            <option value="">{labels.chooseCity}</option>
            {cities.map((city) => (
              <option key={city.id} value={city.id}>
                {city.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field
        form={form}
        name="description"
        label={labels.description}
        hint={labels.descriptionHint}
      >
        <Textarea
          {...form.controlProps("description")}
          defaultValue={initial?.description ?? ""}
          maxLength={ORGANIZER.descriptionMaxLength}
          required
        />
      </Field>
      <Field form={form} name="websiteUrl" label={labels.website} hint={labels.websiteHint}>
        <Input
          {...form.controlProps("websiteUrl")}
          type="url"
          dir="ltr"
          inputMode="url"
          autoComplete="url"
          defaultValue={initial?.websiteUrl ?? ""}
        />
      </Field>
    </>
  );
}

/** Public contact email and phone. */
export function ContactFields({
  form,
  labels,
  initial,
}: {
  form: Form;
  labels: ProfileFieldLabels;
  initial: ProfileFieldValues | null;
}) {
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        <Field form={form} name="contactEmail" label={labels.contactEmail}>
          <Input
            {...form.controlProps("contactEmail")}
            type="email"
            dir="ltr"
            autoComplete="email"
            defaultValue={initial?.contactEmail ?? ""}
            required
          />
        </Field>
        <Field form={form} name="contactPhone" label={labels.contactPhone}>
          <Input
            {...form.controlProps("contactPhone")}
            type="tel"
            dir="ltr"
            autoComplete="tel"
            defaultValue={initial?.contactPhone ?? ""}
            required
          />
        </Field>
      </div>
      <p className="-mt-2 text-small text-muted-foreground">{labels.contactHint}</p>
    </>
  );
}
