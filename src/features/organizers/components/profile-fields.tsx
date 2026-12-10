"use client";

import { useState } from "react";

import { FormField } from "@/components/forms/form-field";
import type { useActionForm } from "@/components/forms/use-action-form";
import { FormSelect } from "@/components/form-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ORGANIZER } from "@/lib/config";
import { cn } from "@/lib/utils";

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
  /** "{count} / {max} caractères", filled in the browser. */
  descriptionCount: string;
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

/** Name, type, city, description and website: the application's first step. */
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
      <FormField form={form} name="name" label={labels.name}>
        <Input
          {...form.controlProps("name")}
          defaultValue={initial?.name ?? ""}
          autoComplete="organization"
          maxLength={ORGANIZER.nameMaxLength}
          required
        />
      </FormField>
      <TypeAndCityFields form={form} labels={labels} initial={initial} cities={cities} />
      <DescriptionField form={form} labels={labels} initial={initial} />
      <WebsiteField form={form} labels={labels} initial={initial} />
    </>
  );
}

/** Organization type and city, side by side on wide screens. `onChange`: either was picked. */
export function TypeAndCityFields({
  form,
  labels,
  initial,
  cities,
  onChange,
}: {
  form: Form;
  labels: ProfileFieldLabels;
  initial: ProfileFieldValues | null;
  cities: { id: string; label: string }[];
  onChange?: () => void;
}) {
  const changed = onChange ? { onValueChange: () => onChange() } : {};
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <FormField form={form} name="organizationType" label={labels.organizationType}>
        <FormSelect
          control={form.controlProps("organizationType")}
          options={ORGANIZER_TYPES.map((type) => ({ value: type, label: labels.types[type] }))}
          defaultValue={initial?.organizationType}
          placeholder={labels.chooseType}
          required
          {...changed}
        />
      </FormField>
      <FormField form={form} name="cityId" label={labels.city}>
        <FormSelect
          control={form.controlProps("cityId")}
          options={cities.map((city) => ({ value: city.id, label: city.label }))}
          defaultValue={initial?.cityId}
          placeholder={labels.chooseCity}
          required
          {...changed}
        />
      </FormField>
    </div>
  );
}

/** The presentation, with a live character count against the minimum and maximum. */
export function DescriptionField({
  form,
  labels,
  initial,
}: {
  form: Form;
  labels: ProfileFieldLabels;
  initial: ProfileFieldValues | null;
}) {
  const [length, setLength] = useState(initial?.description?.trim().length ?? 0);
  const short = length < ORGANIZER.descriptionMinLength;
  return (
    <FormField
      form={form}
      name="description"
      label={labels.description}
      hint={labels.descriptionHint}
    >
      <Textarea
        {...form.controlProps("description")}
        defaultValue={initial?.description ?? ""}
        maxLength={ORGANIZER.descriptionMaxLength}
        onInput={(event) => setLength(event.currentTarget.value.trim().length)}
        required
      />
      <p
        aria-hidden
        className={cn(
          "mt-1 text-end text-caption tabular-nums",
          short ? "text-warning" : "text-muted-foreground",
        )}
      >
        {labels.descriptionCount
          .replace("{count}", String(length))
          .replace("{max}", String(ORGANIZER.descriptionMaxLength))}
      </p>
    </FormField>
  );
}

/** The optional https website. */
export function WebsiteField({
  form,
  labels,
  initial,
}: {
  form: Form;
  labels: ProfileFieldLabels;
  initial: ProfileFieldValues | null;
}) {
  return (
    <FormField form={form} name="websiteUrl" label={labels.website} hint={labels.websiteHint}>
      <Input
        {...form.controlProps("websiteUrl")}
        type="url"
        dir="ltr"
        inputMode="url"
        autoComplete="url"
        defaultValue={initial?.websiteUrl ?? ""}
      />
    </FormField>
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
        <FormField form={form} name="contactEmail" label={labels.contactEmail}>
          <Input
            {...form.controlProps("contactEmail")}
            type="email"
            dir="ltr"
            autoComplete="email"
            defaultValue={initial?.contactEmail ?? ""}
            required
          />
        </FormField>
        <FormField form={form} name="contactPhone" label={labels.contactPhone}>
          <Input
            {...form.controlProps("contactPhone")}
            type="tel"
            dir="ltr"
            autoComplete="tel"
            defaultValue={initial?.contactPhone ?? ""}
            required
          />
        </FormField>
      </div>
      <p className="-mt-2 text-small text-muted-foreground">{labels.contactHint}</p>
    </>
  );
}
