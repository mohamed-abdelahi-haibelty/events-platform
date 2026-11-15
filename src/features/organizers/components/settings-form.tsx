"use client";

import { useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { ImageUploader } from "@/components/media/image-uploader";
import { Button } from "@/components/ui/button";
import type { SafeAction } from "@/lib/safe-action";

import { organizerProfileSchema } from "../schemas";
import {
  ContactFields,
  OrganisationFields,
  type ProfileFieldLabels,
  type ProfileFieldValues,
} from "./profile-fields";

export type SettingsFormLabels = ProfileFieldLabels & {
  logo: string;
  save: string;
  saving: string;
  saved: string;
};

/** Public profile of an approved organizer: what its page and events show. */
export function SettingsForm({
  organizerId,
  labels,
  cities,
  initial,
  action,
}: {
  organizerId: string;
  labels: SettingsFormLabels;
  cities: { id: string; label: string }[];
  initial: ProfileFieldValues & { logoPublicId: string | null };
  action: SafeAction<{ organizerId: string }>;
}) {
  const [logo, setLogo] = useState(initial.logoPublicId);
  const [saved, setSaved] = useState(false);
  const form = useActionForm({
    schema: organizerProfileSchema,
    action,
    onSuccess: () => setSaved(true),
  });
  return (
    <form
      {...form.formProps}
      onChange={() => setSaved(false)}
      className="flex flex-col gap-4 rounded-lg bg-card p-4 lg:p-6"
    >
      <input type="hidden" name="organizerId" value={organizerId} />
      <ImageUploader
        kind="organizer_logo"
        label={labels.logo}
        value={logo}
        onChange={(value) => {
          setLogo(value);
          setSaved(false);
        }}
        name="logoPublicId"
      />
      <OrganisationFields form={form} labels={labels} initial={initial} cities={cities} />
      <ContactFields form={form} labels={labels} initial={initial} />
      <FormAlert message={form.formError} />
      <p role="status" className="text-small text-success empty:hidden">
        {saved ? labels.saved : null}
      </p>
      <Button {...form.submitProps} className="lg:self-end">
        {form.pending ? labels.saving : labels.save}
      </Button>
    </form>
  );
}
