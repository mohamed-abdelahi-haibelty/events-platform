"use client";

import { RotateCcwIcon } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { useActionForm } from "@/components/forms/use-action-form";
import { ImageUploader } from "@/components/media/image-uploader";
import { Button } from "@/components/ui/button";
import { initialsOf } from "@/features/profile/lib/initials";
import type { SafeAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

import { organizerProfileSchema } from "../schemas";
import {
  ContactFields,
  DescriptionField,
  type ProfileFieldLabels,
  type ProfileFieldValues,
  TypeAndCityFields,
  WebsiteField,
} from "./profile-fields";
import { PublicCardPreview, type PreviewLabels, type PreviewValues } from "./public-card-preview";

export type SettingsFormLabels = ProfileFieldLabels & {
  logo: string;
  save: string;
  saving: string;
  saved: string;
  unsaved: string;
  reset: string;
  groups: Record<"identity" | "presentation" | "contact", string>;
  preview: PreviewLabels;
};

type Initial = ProfileFieldValues & { logoPublicId: string | null };

/**
 * Public profile of an approved organizer: what its page and events show, in three
 * groups, beside a live preview of the public card. The verified name is not edited
 * here (`nameSection`, above the form). Unsaved changes are flagged, can be discarded,
 * and leaving the page with them asks first.
 */
export function SettingsForm({
  organizerId,
  labels,
  cities,
  initial,
  action,
  nameSection,
}: {
  organizerId: string;
  labels: SettingsFormLabels;
  cities: { id: string; label: string }[];
  initial: Initial;
  action: SafeAction<{ organizerId: string }>;
  nameSection: ReactNode;
}) {
  // Discarding remounts the form with the last saved values (the page's props).
  const [version, setVersion] = useState(0);
  return (
    <SettingsFormBody
      key={version}
      organizerId={organizerId}
      labels={labels}
      cities={cities}
      initial={initial}
      action={action}
      nameSection={nameSection}
      onDiscard={() => setVersion((value) => value + 1)}
    />
  );
}

function previewOf(initial: Initial): PreviewValues {
  return {
    name: initial.name,
    logoPublicId: initial.logoPublicId,
    description: initial.description ?? "",
    websiteUrl: initial.websiteUrl ?? "",
    contactEmail: initial.contactEmail ?? "",
    contactPhone: initial.contactPhone ?? "",
  };
}

const PREVIEW_FIELDS = {
  description: "description",
  websiteUrl: "websiteUrl",
  contactEmail: "contactEmail",
  contactPhone: "contactPhone",
} as const satisfies Record<string, keyof PreviewValues>;

function SettingsFormBody({
  organizerId,
  labels,
  cities,
  initial,
  action,
  nameSection,
  onDiscard,
}: {
  organizerId: string;
  labels: SettingsFormLabels;
  cities: { id: string; label: string }[];
  initial: Initial;
  action: SafeAction<{ organizerId: string }>;
  nameSection: ReactNode;
  onDiscard: () => void;
}) {
  const [logo, setLogo] = useState(initial.logoPublicId);
  const [preview, setPreview] = useState(() => previewOf(initial));
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const form = useActionForm({
    schema: organizerProfileSchema,
    action,
    onSuccess: () => {
      setSaved(true);
      setDirty(false);
    },
  });

  // Leaving (closing the tab, reloading, another site) with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function changed() {
    setDirty(true);
    setSaved(false);
  }

  function onInput(event: FormEvent<HTMLFormElement>) {
    const target = event.target as HTMLInputElement | HTMLTextAreaElement;
    const field = PREVIEW_FIELDS[target.name as keyof typeof PREVIEW_FIELDS];
    if (field) setPreview((current) => ({ ...current, [field]: target.value }));
    changed();
  }

  const group = "flex flex-col gap-4 rounded-xl bg-card p-4 lg:p-6";
  const heading = "font-display text-base font-extrabold";
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="flex min-w-0 flex-col gap-4">
        {nameSection}
        <form {...form.formProps} onInput={onInput} className="flex flex-col gap-4">
          <input type="hidden" name="organizerId" value={organizerId} />
          <section aria-labelledby="settings-identity" className={group}>
            <h2 id="settings-identity" className={heading}>
              {labels.groups.identity}
            </h2>
            <ImageUploader
              kind="organizer_logo"
              label={labels.logo}
              value={logo}
              onChange={(value) => {
                setLogo(value);
                setPreview((current) => ({ ...current, logoPublicId: value }));
                changed();
              }}
              name="logoPublicId"
              placeholder={<Initials name={initial.name} />}
            />
            <TypeAndCityFields
              form={form}
              labels={labels}
              initial={initial}
              cities={cities}
              onChange={changed}
            />
          </section>
          <section aria-labelledby="settings-presentation" className={group}>
            <h2 id="settings-presentation" className={heading}>
              {labels.groups.presentation}
            </h2>
            <DescriptionField form={form} labels={labels} initial={initial} />
            <WebsiteField form={form} labels={labels} initial={initial} />
          </section>
          <section aria-labelledby="settings-contact" className={group}>
            <h2 id="settings-contact" className={heading}>
              {labels.groups.contact}
            </h2>
            <ContactFields form={form} labels={labels} initial={initial} />
          </section>
          {/* Phones: the save bar stays above the bottom bar while there is something to save. */}
          <div
            className={cn(
              "flex flex-col gap-3 rounded-xl bg-card p-4 lg:flex-row lg:items-center lg:p-4",
              dirty && "sticky bottom-24 z-10 shadow-popover lg:bottom-4",
            )}
          >
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <FormAlert message={form.formError} />
              <p role="status" className="text-small font-semibold empty:hidden">
                {saved ? (
                  <span className="text-success">{labels.saved}</span>
                ) : dirty ? (
                  <span className="text-warning">{labels.unsaved}</span>
                ) : null}
              </p>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row lg:shrink-0">
              {dirty ? (
                <Button type="button" variant="ghost" onClick={onDiscard}>
                  <RotateCcwIcon aria-hidden className="rtl:-scale-x-100" />
                  {labels.reset}
                </Button>
              ) : null}
              <Button {...form.submitProps} width="full" className="sm:w-auto">
                {form.pending ? labels.saving : labels.save}
              </Button>
            </div>
          </div>
        </form>
      </div>
      <PublicCardPreview values={preview} labels={labels.preview} />
    </div>
  );
}

/** The 96 px initials tile a public page shows when there is no logo. */
function Initials({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="flex size-24 items-center justify-center rounded-md bg-brand-lime font-display text-2xl font-extrabold text-foreground"
    >
      {initialsOf({ firstName: null, lastName: null, name })}
    </span>
  );
}
