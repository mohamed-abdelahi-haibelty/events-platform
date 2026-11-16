"use client";

import { FormField } from "@/components/forms/form-field";
import type { useActionForm } from "@/components/forms/use-action-form";
import { Input } from "@/components/ui/input";
import { EVENT_AUTHORING } from "@/lib/config";

export type SourceLabels = {
  sourceLabel: string;
  sourceLabelHint: string;
  sourceUrl: string;
  organizerName: string;
  organizerNameHint: string;
  organizerWebsiteUrl: string;
};
export type SourceValues = {
  sourceLabel: string;
  sourceUrl: string;
  organizerName: string;
  organizerWebsiteUrl: string;
};
type Form = Pick<
  ReturnType<typeof useActionForm<unknown>>,
  "controlProps" | "labelProps" | "errorProps" | "fieldError"
>;

/** Where an added event comes from (shown on its page) and who organizes it, if known. */
export function SourceFields({
  form,
  labels,
  initial,
}: {
  form: Form;
  labels: SourceLabels;
  initial: SourceValues;
}) {
  return (
    <>
      <FormField
        form={form}
        name="sourceLabel"
        label={labels.sourceLabel}
        hint={labels.sourceLabelHint}
      >
        <Input
          {...form.controlProps("sourceLabel")}
          defaultValue={initial.sourceLabel}
          maxLength={EVENT_AUTHORING.sourceLabelMaxLength}
          required
        />
      </FormField>
      <FormField form={form} name="sourceUrl" label={labels.sourceUrl}>
        <Input
          {...form.controlProps("sourceUrl")}
          defaultValue={initial.sourceUrl}
          type="url"
          dir="ltr"
          inputMode="url"
        />
      </FormField>
      <div className="grid gap-4 lg:grid-cols-2">
        <FormField
          form={form}
          name="organizerName"
          label={labels.organizerName}
          hint={labels.organizerNameHint}
        >
          <Input
            {...form.controlProps("organizerName")}
            defaultValue={initial.organizerName}
            maxLength={EVENT_AUTHORING.organizerNameMaxLength}
          />
        </FormField>
        <FormField form={form} name="organizerWebsiteUrl" label={labels.organizerWebsiteUrl}>
          <Input
            {...form.controlProps("organizerWebsiteUrl")}
            defaultValue={initial.organizerWebsiteUrl}
            type="url"
            dir="ltr"
            inputMode="url"
          />
        </FormField>
      </div>
    </>
  );
}
