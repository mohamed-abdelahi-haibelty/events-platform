"use client";

import { FormField } from "@/components/forms/form-field";
import type { useActionForm } from "@/components/forms/use-action-form";
import { FormSelect } from "@/components/form-select";
import { Input } from "@/components/ui/input";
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
      <FormField form={form} name="name" label={labels.name}>
        <Input
          {...form.controlProps("name")}
          defaultValue={initial?.name ?? ""}
          autoComplete="organization"
          maxLength={ORGANIZER.nameMaxLength}
          required
        />
      </FormField>
      <div className="grid gap-4 lg:grid-cols-2">
        <FormField form={form} name="organizationType" label={labels.organizationType}>
          <FormSelect
            control={form.controlProps("organizationType")}
            options={ORGANIZER_TYPES.map((type) => ({ value: type, label: labels.types[type] }))}
            defaultValue={initial?.organizationType}
            placeholder={labels.chooseType}
            required
          />
        </FormField>
        <FormField form={form} name="cityId" label={labels.city}>
          <FormSelect
            control={form.controlProps("cityId")}
            options={cities.map((city) => ({ value: city.id, label: city.label }))}
            defaultValue={initial?.cityId}
            placeholder={labels.chooseCity}
            required
          />
        </FormField>
      </div>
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
          required
        />
      </FormField>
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
